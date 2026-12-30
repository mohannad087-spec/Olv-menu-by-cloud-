-- بعد hardening وexpense وعمود bonus_amount وadvance-installments وpay-date. لا يعيد كتابة دفعات سابقة.
begin;
set local lock_timeout = '5s';
create or replace function public.post_payroll_checked(
  p_id uuid, p_profile uuid, p_start date, p_end date, p_hours numeric, p_wage numeric, p_gross numeric,
  p_advances numeric, p_net numeric, p_note text, p_adj_ids uuid[], p_advance_ids uuid[],
  p_expected_last_end date, p_pay_source text, p_bonus numeric, p_pay_date date,
  p_expected_count integer, p_expected_id uuid, p_expected_carry numeric, p_expected_adj numeric)
returns uuid language plpgsql security invoker set search_path = pg_catalog,public,pg_temp as $$
declare
  latest record;
  a record;
  selected_ids uuid[] := '{}';
  receipt uuid;
  part_id uuid;
  old_bonus text := current_setting('olv.payroll_bonus',true);
  linked_amount numeric;
begin
  if coalesce(public.auth_role(),'') not in ('owner','manager') then raise exception 'غير مصرح'; end if;
  if p_start is null or p_end is null or p_gross is null or p_hours is null or p_wage is null or
     p_advances is null or p_bonus is null or p_bonus < 0 or p_wage < 0 or
     p_id is null or p_profile is null or p_net is null or p_net < 0 or
     (p_net > 0 and p_pay_source is null) or p_advance_ids is null or p_adj_ids is null then
    raise exception 'بيانات الدفع ناقصة';
  end if;
  perform pg_advisory_xact_lock(hashtext('payroll:' || p_profile::text));
  if exists (select 1 from payroll_payments where id=p_id) then
    raise exception 'رقم الدفعة مسجّل مسبقاً. راجع سجل الدفعات';
  end if;
  select id, paid_at, period_end, round(gross_amount - coalesce(advances_deducted,0) - net_amount,2) as carry
    into latest from payroll_payments where profile_id=p_profile order by paid_at desc, id desc limit 1;
  if p_end < latest.period_end then raise exception 'نهاية الفترة أقدم من آخر دفعة'; end if;
  if p_pay_date is not null and latest.paid_at >= ((p_pay_date + time '12:00') at time zone 'Asia/Amman') then
    raise exception 'تاريخ الدفعة يغيّر ترتيب السجل، راجع آخر دفعة';
  end if;
  if latest.id is distinct from p_expected_id or latest.period_end is distinct from p_expected_last_end
    or coalesce(latest.carry,0) is distinct from p_expected_carry
    or (select count(*) from payroll_payments where profile_id=p_profile) is distinct from p_expected_count then
    raise exception 'stale_ledger: تغيّر رصيد الموظف. حدّث الكشف وراجعه قبل الدفع';
  end if;
  perform 1 from payroll_adjustments where profile_id=p_profile and id=any(p_adj_ids) order by id for update;
  if (select coalesce(sum(amount),0) from payroll_adjustments where profile_id=p_profile and id=any(p_adj_ids)
      and settled_payroll_id is null) is distinct from p_expected_adj then
    raise exception 'تغيّرت قيمة الإضافات أو الخصومات. حدّث الكشف';
  end if;
  for a in select * from salary_advances where profile_id=p_profile and id=any(p_advance_ids)
      and paid_at is null and settled_payroll_id is null order by id for update loop
    if a.installment > 0 and a.installment < a.amount then
      if a.expense_id is not null then
        select amount into linked_amount from public.expenses where id=a.expense_id for update;
        if linked_amount is distinct from a.amount then raise exception 'مصروف السلفة لا يطابق المبلغ قبل التقسيط'; end if;
      end if;
      part_id := public.split_advance_installment(a.id,a.installment);
      if a.kind='purchase' and a.sale_id is not null then
        update salary_advances set sale_id=a.sale_id
          where id=part_id and profile_id=p_profile and kind='purchase' and (sale_id is null or sale_id=a.sale_id);
        if not found then raise exception 'تعذّر ربط القسط بفاتورة الموظف'; end if;
      end if;
      selected_ids := array_append(selected_ids, part_id);
    else
      selected_ids := array_append(selected_ids,a.id);
    end if;
  end loop;
  if cardinality(selected_ids) <> cardinality(p_advance_ids) then raise exception 'تغيّرت السلف، حدّث الكشف'; end if;
  -- Preserve the production bonus default without replaying historical backfills.
  perform set_config('olv.payroll_bonus',p_bonus::text,true);
  if p_net=0 then
    receipt := public.record_payroll_payment(p_id,p_profile,p_start,p_end,p_hours,p_wage,p_gross,
      p_advances,p_net,p_note,p_adj_ids,selected_ids,p_expected_last_end);
  else
    receipt := public.record_payroll_payment(p_id,p_profile,p_start,p_end,p_hours,p_wage,p_gross,
      p_advances,p_net,p_note,p_adj_ids,selected_ids,p_expected_last_end,p_pay_source);
  end if;
  perform set_config('olv.payroll_bonus',coalesce(old_bonus,''),true);
  if not exists(select from public.payroll_payments where id=p_id and profile_id=p_profile and bonus_amount=p_bonus)
    then raise exception 'لم يتم تأكيد المكافأة';end if;
  if p_net>0 and not exists(select from public.expenses where payroll_payment_id=p_id and amount=p_net)
    then raise exception 'لم يتم تأكيد مصروف الراتب';end if;
  if receipt is distinct from p_id then raise exception 'لم يتم تأكيد الدفعة'; end if;
  if p_pay_date is not null then perform public.set_payroll_payment_date(receipt,p_pay_date); end if;
  if p_net>0 and not exists (
    select from public.expenses e join public.payroll_payments p on p.id=e.payroll_payment_id
    where p.id=p_id and e.expense_date=coalesce(p_pay_date,(p.paid_at at time zone 'UTC')::date)
  ) then raise exception 'تاريخ مصروف الراتب غير مطابق'; end if;
  if (select id from public.payroll_payments where profile_id=p_profile order by paid_at desc,id desc limit 1)
    is distinct from receipt then raise exception 'تعذّر تأكيد ترتيب الدفعات';end if;
  return receipt;
end $$;
revoke all on function public.post_payroll_checked(uuid,uuid,date,date,numeric,numeric,numeric,numeric,numeric,text,uuid[],uuid[],date,text,numeric,date,integer,uuid,numeric,numeric) from public,anon;
grant execute on function public.post_payroll_checked(uuid,uuid,date,date,numeric,numeric,numeric,numeric,numeric,text,uuid[],uuid[],date,text,numeric,date,integer,uuid,numeric,numeric) to authenticated;
commit;
