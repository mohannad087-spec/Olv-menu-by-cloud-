-- Requires existing staff_purchase_lines_checked and staff_split_void_checked.
begin;
create function public.guard_staff_charge_void_v1() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare sid uuid; d record;
begin
  if tg_table_name = 'salary_advances' then
    if new.kind = 'purchase' and new.sale_id is not null then
      perform 1 from public.sales_entries where id=new.sale_id and status='completed' for update;
      if not found then
        raise exception 'لا يمكن ربط أو تسديد ذمة لبيعة ملغاة أو غير مكتملة' using errcode='P4101';
      end if;
    end if;
    return new;
  end if;
  if new.status is distinct from 'voided' or old.status='voided' then return new; end if;
  if tg_table_name='sale_items' then sid:=old.sale_id; else sid:=old.id; end if;
  for d in select paid_at,settled_payroll_id,installment from public.salary_advances
    where sale_id=sid and kind='purchase' order by id for update
  loop
    if d.paid_at is not null or d.settled_payroll_id is not null or d.installment is not null then
      raise exception 'ذمة مسددة أو مقسطة، راجع الرواتب قبل الإلغاء' using errcode='P4102';
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.guard_staff_charge_void_v1() from public;
create trigger guard_staff_charge_void_v1 before update of status on public.sales_entries
for each row execute function public.guard_staff_charge_void_v1();
create trigger guard_staff_charge_void_v1 before update of status on public.sale_items
for each row execute function public.guard_staff_charge_void_v1();
create trigger guard_staff_charge_void_v1 before insert or update of sale_id,kind,paid_at,settled_payroll_id on public.salary_advances
for each row execute function public.guard_staff_charge_void_v1();
commit;
