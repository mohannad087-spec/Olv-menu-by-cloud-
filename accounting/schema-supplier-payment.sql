-- Phase 3. Requires supplier_balances and purchase_invoice_settlement. No backfill.
begin;
set local lock_timeout='5s';
create function public.pay_supplier_checked(
 p_ref uuid,p_supplier uuid,p_invoice uuid,p_amount numeric,p_expected numeric,
 p_method text,p_date date,p_description text,p_allow_credit boolean
) returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 actor uuid := auth.uid();
 receipt public.supplier_transactions%rowtype;
 outstanding numeric;
 net numeric;
begin
 if actor is null or public.is_admin() is not true then raise exception 'غير مصرح'; end if;
 if p_ref is null or p_supplier is null or p_date is null or p_method is null
   or p_method not in ('cash','bank','click') or p_expected is null or p_amount is null
   or not (p_amount>0 and p_amount<10000000000 and p_amount=round(p_amount,2)) then
   raise exception 'بيانات دفعة المورد غير صالحة';
 end if;
 -- Replays are matched before checking the balance changed by this payment.
 perform pg_advisory_xact_lock(hashtextextended(p_ref::text,73));
 select * into receipt from public.supplier_transactions where id=p_ref for update;
 if found then
   if (receipt.supplier_id,receipt.created_by,receipt.type,receipt.invoice_id,receipt.applies_to_invoice,
       receipt.amount,receipt.payment_method,receipt.transaction_date,receipt.description)
     is distinct from (p_supplier,actor,'payment'::text,null::uuid,p_invoice,p_amount,p_method,p_date,p_description)
     then raise exception 'مرجع الدفعة مرتبط بعملية مختلفة'; end if;
   return receipt.id;
 end if;
 if p_invoice is not null then
   perform 1 from public.purchase_invoices where id=p_invoice and supplier_id=p_supplier
     and status='active' and payment_type<>'cash' for update;
   if not found then raise exception 'الفاتورة ملغاة أو غير مطابقة للمورد'; end if;
 end if;
 -- Both checkout screens serialize on the same supplier. Read balances after waiting.
 perform 1 from public.suppliers where id=p_supplier for update;
 if not found then raise exception 'المورد غير موجود'; end if;
 select coalesce((select balance from public.supplier_balances where supplier_id=p_supplier),0) into net;
 if p_invoice is null then
   outstanding:=net;
 else
   select case when count(*)=1 then max(remaining) end into outstanding
     from public.purchase_invoice_settlement where supplier_id=p_supplier and invoice_id=p_invoice;
 end if;
 if outstanding is distinct from p_expected then
   raise exception 'تغيّر الرصيد أو تعذّر التحقق منه، راجع الدفعات وحدّث الشاشة';
 end if;
 if p_amount>least(outstanding,net) and (p_invoice is not null or p_allow_credit is not true) then
   raise exception 'المبلغ أكبر من المستحق بعد الدفعات والمرتجعات، راجع كشف المورد';
 end if;
 insert into public.supplier_transactions(id,supplier_id,type,amount,description,transaction_date,created_by,applies_to_invoice,payment_method)
 values(p_ref,p_supplier,'payment',p_amount,p_description,p_date,actor,p_invoice,p_method)
 returning * into receipt;
 if receipt.id is distinct from p_ref then raise exception 'لم يتم تأكيد دفعة المورد'; end if;
 return receipt.id;
end $$;
revoke all on function public.pay_supplier_checked(uuid,uuid,uuid,numeric,numeric,text,date,text,boolean) from public,anon;
grant execute on function public.pay_supplier_checked(uuid,uuid,uuid,numeric,numeric,text,date,text,boolean) to authenticated;
commit;
