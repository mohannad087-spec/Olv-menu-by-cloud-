-- إلغاء بيعة «على حساب الموظف» لازم يلغي ذمتها غير المسوّاة (تدقيق 2026-12-26، البيعة 14864)
-- ما بنلمس أي ذمة اتسوّت بدفعة راتب: هذي بتحتاج قرار يدوي بتسوية عكسية.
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

drop trigger if exists trg_void_staff_charge on public.sales_entries;
create trigger trg_void_staff_charge after update of status on public.sales_entries
  for each row execute function public._tg_void_staff_charge();

-- إلغاء صنف واحد: ننقص الذمة غير المسوّاة بقيمة الصنف (وتنحذف لو صارت صفر)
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

drop trigger if exists trg_void_item_staff_charge on public.sale_items;
create trigger trg_void_item_staff_charge after update of status on public.sale_items
  for each row execute function public._tg_void_item_staff_charge();
