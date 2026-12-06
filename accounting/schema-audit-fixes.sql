-- «المدقق الذكي»: تصحيح تاريخ فاتورة مشتريات انكتب غلط (مثلاً 2026-02-12 بدل 2026-12-02) بضغطة وحدة.
-- الفاتورة إلها نسخ من التاريخ بأكتر من جدول (سطورها، مصروفها، قيد المورّد ودفعة الفاتورة)، فبنغيّرهم كلهم
-- مع بعض بدالة وحدة بالسيرفر (للمالك والمدير بس) بدل ما الصفحة تعدّل كل جدول لحاله.
-- المبالغ ما بتتغير، بس التاريخ. آمنة للتشغيل أكتر من مرة.
create or replace function public.fix_purchase_invoice_date(p_invoice_id uuid, p_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.purchase_invoices%rowtype;
begin
  if not public.is_admin() then
    raise exception 'بس المالك أو المدير بيقدر يصحّح تاريخ فاتورة';
  end if;
  if p_date is null or p_date > current_date + 1 or p_date < current_date - 400 then
    raise exception 'التاريخ لازم يكون بآخر سنة ومش بالمستقبل';
  end if;
  select * into v_inv from public.purchase_invoices where id = p_invoice_id for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  if v_inv.status <> 'active' then raise exception 'الفاتورة ملغاة'; end if;
  if v_inv.invoice_date = p_date then return; end if;

  update public.purchase_invoices set invoice_date = p_date where id = p_invoice_id;
  update public.purchases set purchase_date = p_date where invoice_id = p_invoice_id;
  -- قيد الفاتورة ودفعة «عند الفاتورة» (المسجّلين مع الفاتورة نفسها) — الدفعات اللاحقة إلها تاريخها الخاص وما بنلمسها
  update public.supplier_transactions set transaction_date = p_date
    where invoice_id = p_invoice_id and transaction_date = v_inv.invoice_date;
  if v_inv.expense_id is not null then
    update public.expenses set expense_date = p_date where id = v_inv.expense_id and expense_date = v_inv.invoice_date;
  end if;
end;
$$;

revoke all on function public.fix_purchase_invoice_date(uuid, date) from public, anon;
grant execute on function public.fix_purchase_invoice_date(uuid, date) to authenticated;
