-- بعد schema-void-staff-charge وschema-stock-integrity. لا يغيّر الإلغاءات القديمة.
begin;
set local lock_timeout = '5s';
create or replace function public._tg_void_staff_charge()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'voided' and old.status is distinct from 'voided' then
    delete from public.salary_advances where sale_id=new.id and kind='purchase'
      and settled_payroll_id is null and paid_at is null;
  end if;
  return new;
end $$;

create or replace function public._tg_void_item_staff_charge()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  debt record;
  remaining numeric;
  cancelled numeric;
  balance numeric;
begin
  if new.status <> 'voided' or old.status = 'voided' then return new; end if;
  select id,amount into debt from public.salary_advances where sale_id=new.sale_id and kind='purchase'
    and settled_payroll_id is null and paid_at is null for update;
  if not found then return new; end if;
  if exists (select 1 from public.salary_advances where sale_id=new.sale_id and kind='purchase' and id<>debt.id) then
    raise exception 'ذمة موزعة على أكثر من سجل. راجع التسوية قبل الإلغاء';
  end if;
  select coalesce(sum(round((unit_price+coalesce(addons_total,0))*qty,2)),0) into remaining
    from public.sale_items where sale_id=new.sale_id and status='completed';
  cancelled := round((new.unit_price+coalesce(new.addons_total,0))*new.qty,2);
  if remaining + cancelled <= 0 then return new; end if;
  -- نفس تقريب ردّ الصنف في void_sale_item: حصة الذمة الصافية، لا السعر قبل الخصم.
  balance := debt.amount - round(debt.amount * cancelled / (remaining+cancelled),2);
  if balance <= 0 then
    delete from public.salary_advances where id=debt.id;
  else
    update public.salary_advances set amount=balance where id=debt.id;
  end if;
  return new;
end $$;
revoke all on function public._tg_void_staff_charge(), public._tg_void_item_staff_charge() from public,anon,authenticated;
commit;
