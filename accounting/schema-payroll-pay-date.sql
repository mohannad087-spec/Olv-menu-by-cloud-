-- تغيير تاريخ دفعة راتب (المالك/المدير): بيعدّل paid_at للدفعة وتاريخ مصروف الرواتب المرتبط فيها.
-- ممنوع تاريخ بالمستقبل، وممنوع أقدم من آخر دفعة ثانية لنفس الموظف (حتى ما يختل ترتيب الحساب).
create or replace function public.set_payroll_payment_date(p_id uuid, p_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.auth_role();
  v_prof uuid;
  v_today date := (now() at time zone 'Asia/Amman')::date;
  v_prev date;
begin
  if v_role is null or v_role not in ('owner', 'manager') then raise exception 'غير مصرّح'; end if;
  if p_date is null or p_date > v_today then raise exception 'تاريخ غير صالح'; end if;
  select profile_id into v_prof from payroll_payments where id = p_id;
  if not found then raise exception 'الدفعة غير موجودة'; end if;
  select max((paid_at at time zone 'Asia/Amman')::date) into v_prev from payroll_payments where profile_id = v_prof and id <> p_id and paid_at < (select paid_at from payroll_payments where id = p_id);
  if v_prev is not null and p_date < v_prev then raise exception 'التاريخ أقدم من دفعة سابقة (%)', v_prev; end if;
  update payroll_payments set paid_at = ((p_date::text || ' 12:00:00+03')::timestamptz) where id = p_id;
  update expenses set expense_date = p_date where payroll_payment_id = p_id;
end;
$$;
revoke all on function public.set_payroll_payment_date(uuid, date) from public, anon;
grant execute on function public.set_payroll_payment_date(uuid, date) to authenticated;
