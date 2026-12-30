-- After stock phase 2. Install before updating the supplier UI. No historical allocations.
begin;
set local lock_timeout='5s';
alter table public.purchase_returns add column request_ref uuid unique,add column request_body jsonb;
create index return_active_vendor on public.purchase_returns(supplier_id) where status='active';
revoke insert,update,delete on public.purchase_returns from public,anon,authenticated;
revoke execute on function public.record_purchase_return(uuid,date,text,jsonb,numeric), public.void_purchase_return(uuid,text) from public,anon,authenticated;

-- Allocate the invoice total across gross line weights. Cumulative rounding preserves the last cent.
create function public.vendor_return_options(p_vendor uuid)
returns table(line_id uuid,invoice_id uuid,doc text,day date,item uuid,kind text,label text,unit text,
 purchased numeric,remaining numeric,credit_left numeric)
language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 with weights as (
  select p.*,i.doc_no,i.invoice_date,i.total_amount gross,
   round(p.quantity*coalesce(p.list_price,p.unit_price),2)*
   case when i.tax_inclusive then 1 else 1+coalesce(p.line_tax_rate,i.tax_rate,0)/100 end w
  from public.purchases p join public.purchase_invoices i on i.id=p.invoice_id
  where i.status='active' and i.supplier_id=p_vendor and public.is_admin() is true
 ), amounts as (
  select w.*,sum(w.w) over(partition by w.invoice_id) denom,
   sum(w.w) over(partition by w.invoice_id order by w.id) cum from weights w
 ), used as (
  select l->>'purchase_id' pid,l->>'item_id' iid,l->>'kind' k,
   sum((l->>'qty')::numeric) q,sum((l->>'credit')::numeric) c
  from public.purchase_returns r cross join lateral jsonb_array_elements(r.lines) l
  where r.status='active' and r.supplier_id=p_vendor group by 1,2,3
 )
 select a.id,a.invoice_id,coalesce(a.doc_no::text,a.invoice_id::text),a.invoice_date,
   coalesce(a.ingredient_id,a.supply_id),case when a.ingredient_id is null then 'supply' else 'ingredient' end,
   a.item_name,coalesce(a.stock_unit,a.unit),a.quantity*a.stock_factor,a.quantity*a.stock_factor-coalesce(u.q,0),
   round(a.gross*a.cum/nullif(a.denom,0),2)-round(a.gross*(a.cum-a.w)/nullif(a.denom,0),2)-coalesce(u.c,0)
 from amounts a left join used u on u.pid=a.id::text
 left join public.ingredients i on i.id=a.ingredient_id left join public.supplies s on s.id=a.supply_id
 where a.supplier_id=p_vendor and num_nonnulls(a.ingredient_id,a.supply_id)=1
 and coalesce(a.stock_unit,a.unit)=coalesce(i.unit,s.unit)
 and a.quantity*a.stock_factor>coalesce(u.q,0) and a.w>0
 and not exists(select from used x where x.pid is null and x.iid=coalesce(a.ingredient_id,a.supply_id)::text)
 order by a.invoice_date desc,a.id
$$;

create function public.record_linked_return(p_ref uuid,p_vendor uuid,p_day date,p_reason text,p_lines jsonb,p_amount numeric)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 req jsonb:=jsonb_build_array(p_vendor,p_day,p_reason,p_lines,p_amount);
 prior public.purchase_returns;
 rid uuid; l jsonb; o record; q numeric; credit numeric; total numeric:=0; after_stock numeric;
 result jsonb:='[]'; goods boolean;
begin
 if public.is_admin() is not true or auth.uid() is null or p_ref is null then raise exception 'غير مصرح'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_ref::text,418));
 select * into prior from public.purchase_returns where request_ref=p_ref;
 if found then
  if prior.created_by is distinct from auth.uid() or prior.request_body is distinct from req or prior.status<>'active'
    then raise exception 'مرجع مستخدم أو ملغى';end if;
  return prior.id;
 end if;
 if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines)>100
 or p_day is null or p_day not between current_date-400 and current_date+1 or length(trim(coalesce(p_reason,''))) not between 3 and 300
 then raise exception 'راجع التاريخ والسبب والأسطر';end if;
 perform 1 from public.suppliers where id=p_vendor for update;
 if not found then raise exception 'المورد غير موجود';end if;
 goods:=jsonb_array_length(p_lines)>0;
 if goods then
  if p_amount is not null or (select count(distinct (v->>'line_id')::uuid) from jsonb_array_elements(p_lines)v)<>jsonb_array_length(p_lines)
  then raise exception 'سطر مكرر أو مبلغ غير مسموح';end if;
  perform 1 from public.purchase_invoices i join public.purchases p on p.invoice_id=i.id
   where p.id in (select (v->>'line_id')::uuid from jsonb_array_elements(p_lines)v)
   order by i.id,p.id for update of i,p;
  for l in select v from jsonb_array_elements(p_lines)v order by v->>'line_id' loop
   select * into o from public.vendor_return_options(p_vendor) where line_id=(l->>'line_id')::uuid;
   if not found then raise exception 'السطر غير متاح أو له مرتجع قديم غير مربوط، راجع الفاتورة';end if;
   if p_day<o.day or (o.item,o.unit,o.remaining,o.credit_left) is distinct from
     ((l->>'item')::uuid,l->>'unit',(l->>'remaining')::numeric,(l->>'credit_left')::numeric)
     then raise exception 'تغيّر السطر أو التاريخ يسبق الشراء، حدّث الشاشة';end if;
   q:=(l->>'qty')::numeric;
   if q is null or q<=0 or q>o.remaining or q<>round(q,3) then raise exception 'الكمية تتجاوز المتبقي أو غير صالحة';end if;
   credit:=round(o.credit_left*q/o.remaining,2);
   if credit is null or credit<=0 then raise exception 'قيمة السطر غير قابلة للاعتماد';end if;
   total:=total+credit;
   if o.kind='ingredient' then
    update public.ingredients set current_stock=current_stock-q where id=o.item and unit=o.unit and current_stock>=q returning current_stock into after_stock;
   else
    update public.supplies set current_stock=current_stock-q where id=o.item and unit=o.unit and current_stock>=q returning current_stock into after_stock;
   end if;
   if not found then raise exception 'المخزون غير كافٍ أو الوحدة تغيّرت';end if;
   insert into public.stock_movements(item_kind,item_id,item_name,delta,stock_after,reason,note)
    values(o.kind,o.item,o.label,-q,after_stock,'adjust','مرتجع فاتورة '||o.doc||' — '||left(p_reason,100));
   result:=result||jsonb_build_object('purchase_id',o.line_id,'invoice_id',o.invoice_id,'item_id',o.item,'kind',o.kind,
    'unit',o.unit,'name',o.label,'qty',q,'unit_price',credit/q,'credit',credit);
  end loop;
 else
  total:=p_amount;
 end if;
 if total is null or not(total>0 and total<=1000000 and total=round(total,2)) then raise exception 'قيمة غير صالحة';end if;
 insert into public.purchase_returns(supplier_id,return_date,reason,total_amount,lines,request_ref,request_body)
 values(p_vendor,p_day,trim(p_reason),total,result,p_ref,req) returning id into rid;
 insert into public.supplier_transactions(supplier_id,type,amount,description,transaction_date,created_by,return_id)
 values(p_vendor,'credit',total,case when goods then 'مرتجع بضاعة' else 'إشعار دائن' end||' — '||left(p_reason,120),p_day,auth.uid(),rid);
 return rid;
end $$;

create function public.cancel_linked_return(p_return_id uuid,p_reason text) returns uuid
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare r public.purchase_returns; l jsonb;
begin
 if public.is_owner() is not true then raise exception 'للمالك فقط';end if;
 perform 1 from public.suppliers where id=(select supplier_id from public.purchase_returns where id=p_return_id) for update;
 select * into strict r from public.purchase_returns where id=p_return_id for update;
 if r.status='voided' then return r.id;end if;
 for l in select * from jsonb_array_elements(r.lines) loop
  if l->>'kind'='ingredient' then
   perform 1 from public.ingredients where id=(l->>'item_id')::uuid and unit=l->>'unit' for update;
  else
   perform 1 from public.supplies where id=(l->>'item_id')::uuid and unit=l->>'unit' for update;
  end if;
  if not found then raise exception 'راجع وحدة المادة قبل الإلغاء';end if;
 end loop;
 perform public.void_purchase_return(p_return_id,p_reason);
 return r.id;
end $$;

create function public._guard_return_source() returns trigger language plpgsql security definer
 set search_path=pg_catalog,public,pg_temp as $$
begin
 if exists(select from public.purchase_returns r where r.status='active' and
   r.lines @> jsonb_build_array(jsonb_build_object(case when tg_table_name='purchases' then 'purchase_id' else 'invoice_id' end,old.id)))
 then raise exception 'ألغِ المرتجع المرتبط أولًا';end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger linked_source before delete or update of quantity,unit_price,list_price,invoice_id,supplier_id,unit,line_tax_rate on public.purchases for each row execute function public._guard_return_source();
create trigger linked_invoice before delete or update of status,total_amount,supplier_id,tax_rate,tax_inclusive on public.purchase_invoices for each row execute function public._guard_return_source();
revoke all on function public._guard_return_source(),public.vendor_return_options(uuid),public.record_linked_return(uuid,uuid,date,text,jsonb,numeric),public.cancel_linked_return(uuid,text) from public,anon;
grant execute on function public.vendor_return_options(uuid),public.record_linked_return(uuid,uuid,date,text,jsonb,numeric),public.cancel_linked_return(uuid,text) to authenticated;
commit;
