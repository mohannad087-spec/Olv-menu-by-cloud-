-- After purchase orders and stock phase 2. No historical inference.
begin;
set local lock_timeout='5s';
alter table public.purchase_orders add column receipt_version bigint not null default 1, add column partial_receipt boolean not null default false;
create table public.po_requests(
 ref uuid primary key, actor uuid not null, payload jsonb not null, result jsonb not null
);
create table public.po_receipts(
 invoice_id uuid primary key references public.purchase_invoices(id),
 order_id uuid not null references public.purchase_orders(id),
 received jsonb not null, reversed boolean not null default false
);
create index po_active_receipts on public.po_receipts(order_id) where not reversed;
alter table public.po_requests enable row level security;
alter table public.po_receipts enable row level security;
revoke all on public.po_requests,public.po_receipts from public,anon,authenticated;
revoke insert,update,delete on public.purchase_order_lines,public.purchase_orders from public,anon,authenticated;
revoke execute on function public.save_purchase_order(uuid,uuid,text,jsonb),public.set_purchase_order_status(uuid,text) from public,anon,authenticated;

create function public.save_order_checked(p_ref uuid,p_order_id uuid,p_version bigint,p_supplier_id uuid,p_notes text,p_lines jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare req jsonb:=jsonb_build_array('save',p_order_id,p_version,p_supplier_id,p_notes,p_lines);
 prev public.po_requests; o public.purchase_orders; saved uuid; result jsonb;
begin
 if auth.uid() is null or public.is_admin() is not true or p_ref is null then raise exception 'غير مصرح';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_ref::text,419));
 select * into prev from public.po_requests where ref=p_ref;
 if found then
  if prev.actor<>auth.uid() or prev.payload<>req then raise exception 'مرجع مستخدم، حدّث الصفحة';end if;
  return prev.result;
 end if;
 if p_order_id is not null then
  select * into strict o from public.purchase_orders where id=p_order_id for update;
  if o.status<>'draft' or o.receipt_version is distinct from p_version then raise exception 'المسوّدة تغيّرت، حدّث الصفحة';end if;
  delete from public.purchase_order_lines where order_id=p_order_id;
 end if;
 saved:=public.save_purchase_order(p_order_id,p_supplier_id,p_notes,p_lines);
 if exists(select from public.purchase_order_lines where order_id=saved and qty*factor<>round(qty*factor,3)) then
  raise exception 'راجع دقة التحويل لوحدة المخزون';end if;
 update public.purchase_orders set receipt_version=coalesce(o.receipt_version,0)+1 where id=saved
 returning jsonb_build_object('id',id,'version',receipt_version) into strict result;
 insert into public.po_requests values(p_ref,auth.uid(),req,result);
 return result;
end $$;

create function public.change_order_checked(p_order_id uuid,p_status text,p_version bigint) returns uuid
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if public.is_admin() is not true or p_status is null or p_status not in ('sent','cancelled') then raise exception 'الاستلام من الفاتورة فقط';end if;
 perform 1 from public.purchase_orders where id=p_order_id and receipt_version=p_version
   and (status='draft' or (status='sent' and p_status='cancelled')) for update;
 if not found then raise exception 'تغيّرت الطلبية، حدّث السجل وراجعها قبل المتابعة';end if;
 if exists(select from public.po_receipts where order_id=p_order_id and not reversed) then raise exception 'الطلبية مستلمة جزئياً، راجع فواتيرها';end if;
 perform public.set_purchase_order_status(p_order_id,p_status);
 update public.purchase_orders set receipt_version=receipt_version+1 where id=p_order_id;
 return p_order_id;
end $$;

-- Snapshot quantities in stock units. Block conversions on a linked line until all receipts are reversed.
create function public.order_remaining(p_order uuid)
returns table(id uuid,ingredient_id uuid,supply_id uuid,qty numeric,order_unit text,factor numeric,stock_unit text,est_unit_price numeric,remaining numeric)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 with used as (
  select (x->>'order_line')::uuid k,sum((x->>'qty')::numeric) q from public.po_receipts r,
   lateral jsonb_array_elements(r.received)x where r.order_id=p_order and not r.reversed group by 1
 )
 select l.id,l.ingredient_id,l.supply_id,l.qty,l.order_unit,l.factor,l.stock_unit,l.est_unit_price,l.qty*l.factor-coalesce(u.q,0)
 from public.purchase_order_lines l left join used u on u.k=l.id
 where public.is_admin() is true and l.order_id=p_order order by l.id
$$;
create function public._guard_received_line() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if exists(select from public.po_receipts where order_id=old.order_id and not reversed
   and exists(select from jsonb_array_elements(received) x where (x->>'order_line')::uuid=old.id)) then
  raise exception 'السطر مرتبط باستلام، راجع الفاتورة قبل تحويل المادة';end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger guard_received_line before update or delete on public.purchase_order_lines for each row execute function public._guard_received_line();

create function public.receive_order_checked(p_order uuid,p_version bigint,p_ref uuid,p_supplier_id uuid,p_invoice_no text,
 p_invoice_date date,p_paid numeric,p_notes text,p_attachment text,p_lines jsonb,p_discount_amount numeric,
 p_discount_pct numeric,p_tax_rate numeric,p_tax_inclusive boolean,p_tax_recoverable boolean)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 req jsonb:=jsonb_build_array('receive',p_order,p_version,p_supplier_id,p_invoice_no,p_invoice_date,p_paid,p_notes,p_attachment,p_lines,p_discount_amount,p_discount_pct,p_tax_rate,p_tax_inclusive,p_tax_recoverable);
 prev public.po_requests; o public.purchase_orders; x jsonb; l record; q numeric; inv uuid; done boolean; actual text;
begin
 if public.is_admin() is not true or auth.uid() is null or p_ref is null then raise exception 'غير مصرح';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_ref::text,419));
 select * into prev from public.po_requests where ref=p_ref;
 if found then
  if prev.actor<>auth.uid() or prev.payload<>req or not exists(select from public.po_receipts where invoice_id=(prev.result->>'id')::uuid and not reversed)
    then raise exception 'مرجع مستخدم أو ملغى';end if;
  return (prev.result->>'id')::uuid;
 end if;
 select * into strict o from public.purchase_orders where id=p_order for update;
 if o.status not in ('draft','sent') or o.receipt_version is distinct from p_version or p_supplier_id is null or o.supplier_id is distinct from p_supplier_id
 then raise exception 'تغيّرت الطلبية أو المورّد، حدّث الصفحة';end if;
 if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100
 or (select count(distinct (v->>'order_line')::uuid) from jsonb_array_elements(p_lines)v)<>jsonb_array_length(p_lines)
 then raise exception 'راجع السطور المكررة أو غير المرتبطة';end if;
 perform 1 from public.purchase_order_lines where order_id=p_order order by id for update;
 for x in select * from jsonb_array_elements(p_lines) loop
  select * into strict l from public.order_remaining(p_order) where id=(x->>'order_line')::uuid;
  q:=(x->>'qty')::numeric;
  if (l.ingredient_id,l.supply_id,l.stock_unit) is distinct from ((x->>'ingredient_id')::uuid,(x->>'supply_id')::uuid,x->>'stock_unit')
    or q is null or q<=0 or q<>round(q,3) or q>l.remaining then raise exception 'المادة أو الكمية المتبقية غير مطابقة';end if;
  if l.ingredient_id is not null then select unit into actual from public.ingredients where id=l.ingredient_id for update;
  else select unit into actual from public.supplies where id=l.supply_id for update;end if;
  if actual is distinct from l.stock_unit then raise exception 'وحدة المادة تغيّرت';end if;
 end loop;
 inv:=public.record_purchase_invoice(p_supplier_id,p_invoice_no,p_invoice_date,p_paid,p_notes,p_attachment,p_lines,p_discount_amount,p_discount_pct,p_tax_rate,p_tax_inclusive,p_tax_recoverable);
 insert into public.po_receipts(invoice_id,order_id,received) values(inv,p_order,p_lines);
 select not exists(select from public.order_remaining(p_order) where remaining>0) into done;
 update public.purchase_orders set status=case when done then 'received' else 'sent' end,
 partial_receipt=not done,received_at=case when done then now() end,receipt_version=receipt_version+1 where id=p_order;
 insert into public.po_requests values(p_ref,auth.uid(),req,jsonb_build_object('id',inv));
 return inv;
end $$;
create function public._reverse_order_receipt() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare po uuid;
begin
 if new.replaced_by is not null and exists(select from public.po_receipts where invoice_id=old.id)
 then raise exception 'ألغِ فاتورة الاستلام ثم استلم من الطلبية مجددًا';end if;
 if old.status='active' and new.status='voided' then
  update public.po_receipts set reversed=true where invoice_id=old.id and not reversed returning order_id into po;
  if found then
   perform 1 from public.purchase_orders where id=po for update;
   update public.purchase_orders set status='sent',received_at=null,receipt_version=receipt_version+1,
    partial_receipt=exists(select from public.po_receipts where order_id=po and not reversed)
    where id=po;
  end if;
 end if;
 return new;
end $$;
create trigger reverse_order_receipt after update of status,replaced_by on public.purchase_invoices for each row execute function public._reverse_order_receipt();
revoke all on function public._reverse_order_receipt(),public._guard_received_line(),public.order_remaining(uuid),public.change_order_checked(uuid,text,bigint),public.save_order_checked(uuid,uuid,bigint,uuid,text,jsonb),public.receive_order_checked(uuid,bigint,uuid,uuid,text,date,numeric,text,text,jsonb,numeric,numeric,numeric,boolean,boolean) from public,anon;
grant execute on function public.order_remaining(uuid),public.change_order_checked(uuid,text,bigint),public.save_order_checked(uuid,uuid,bigint,uuid,text,jsonb),public.receive_order_checked(uuid,bigint,uuid,uuid,text,date,numeric,text,text,jsonb,numeric,numeric,numeric,boolean,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
