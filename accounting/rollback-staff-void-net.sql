-- Restore prior functions only. Keep triggers and all recorded transactions.
begin;
set local lock_timeout='5s';
create or replace function public._tg_void_staff_charge()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'voided' and old.status is distinct from 'voided' then
    delete from public.salary_advances
     where sale_id = new.id and kind = 'purchase' and settled_payroll_id is null;
  end if;
  return new;
end $$;
revoke all on function public._tg_void_staff_charge() from public, anon, authenticated;


create or replace function public._tg_void_item_staff_charge()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_line numeric;
begin
  if new.status = 'voided' and old.status is distinct from 'voided' then
    v_line := round((coalesce(new.unit_price,0) + coalesce(new.addons_total,0)) * coalesce(new.qty,0), 2);
    delete from public.salary_advances
     where sale_id = new.sale_id and kind = 'purchase' and settled_payroll_id is null and amount <= v_line;
    update public.salary_advances
       set amount = round(amount - v_line, 2)
     where sale_id = new.sale_id and kind = 'purchase' and settled_payroll_id is null;
  end if;
  return new;
end $$;
revoke all on function public._tg_void_item_staff_charge() from public, anon, authenticated;

commit;
