-- تحويل سلفة (غير مسوّاة) لدفعة راتب: بتنسجّل دفعة جزئية بنفس المبلغ على آخر فترة مدفوعة (بدون ما تضيع ساعات)،
-- فالرصيد على الموظف بيضل نفسه تماماً (الباقي له ناقص المبلغ)، وبس بتظهر كدفعة راتب مش سلفة.
-- مصروف السلفة (إذا إلها) بينربط بالدفعة، فما بينعد المصروف مرتين. بعدها السلفة بتنحذف.
create or replace function public.convert_advance_to_payment(p_advance uuid)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  a salary_advances%rowtype;
  last_p payroll_payments%rowtype;
  v_id uuid := gen_random_uuid();
  v_carry numeric;
  v_end date;
begin
  select * into a from salary_advances where id = p_advance for update;
  if not found then raise exception 'السلفة مش موجودة' using errcode = '22023'; end if;
  if a.kind <> 'advance' or a.settled_payroll_id is not null or a.paid_at is not null then
    raise exception 'هاي مش سلفة نقدية غير مسوّاة' using errcode = '22023';
  end if;
  select * into last_p from payroll_payments where profile_id = a.profile_id order by paid_at desc limit 1;
  if not found then raise exception 'ما في دفعة راتب سابقة لهالموظف، سجّل دفعته الأولى من صفحة الرواتب' using errcode = '22023'; end if;
  select max(period_end) into v_end from payroll_payments where profile_id = a.profile_id;
  v_carry := coalesce(last_p.gross_amount, 0) - coalesce(last_p.advances_deducted, 0) - coalesce(last_p.net_amount, 0);
  perform public.record_payroll_payment(
    v_id, a.profile_id, v_end, v_end, 0, coalesce(last_p.hourly_wage, 0),
    v_carry, 0, a.amount, 'دفعة سلفة (محوّلة من سلفة ' || a.advance_date || ')', '{}'::uuid[], '{}'::uuid[], v_end);
  if a.expense_id is not null then
    update expenses set payroll_payment_id = v_id, description = 'راتب (دفعة محوّلة من سلفة ' || a.advance_date || ')' where id = a.expense_id;
    update salary_advances set expense_id = null where id = a.id;
  end if;
  delete from salary_advances where id = a.id;
  return v_id;
end;
$$;
