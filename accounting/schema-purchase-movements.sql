-- فواتير الشراء تنكتب تلقائيًا بسجل الحركات (stock_movements) بسبب «purchase»
-- • إضافة فاتورة: حركة موجبة لكل سطر (الرصيد بيزيد أصلًا من record_purchase_invoice)
-- • إلغاء فاتورة (وتعديلها = إلغاء + تسجيل جديد): حركة سالبة لكل سطر
-- ما بنلمس دوال الفواتير نفسها: تريجرين بس، فالأرقام والمصروفات ما بتتغيّر.
-- مطبّق على قاعدة البيانات الحيّة 2026-12-11 (الفواتير قبل هالتاريخ ما انضافت).

alter table public.stock_movements drop constraint if exists stock_movements_reason_check;
alter table public.stock_movements add constraint stock_movements_reason_check
  check (reason = any (array['adjust','count','waste','purchase']));

create or replace function public._tg_purchase_line_movement() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v_doc int; v_name text; v_after numeric; v_kind text; v_id uuid;
begin
  if new.invoice_id is null then return new; end if;
  select doc_no into v_doc from public.purchase_invoices where id = new.invoice_id;
  if new.ingredient_id is not null then
    v_kind := 'ingredient'; v_id := new.ingredient_id;
    select name, current_stock into v_name, v_after from public.ingredients where id = v_id;
  elsif new.supply_id is not null then
    v_kind := 'supply'; v_id := new.supply_id;
    select name, current_stock into v_name, v_after from public.supplies where id = v_id;
  else return new; end if;
  if v_name is null then return new; end if;
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
  values (v_kind, v_id, v_name, new.quantity, v_after, 'purchase', 'فاتورة شراء #' || coalesce(v_doc::text, ''));
  return new;
end $$;

create or replace function public._tg_purchase_void_movement() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare r record; v_name text; v_after numeric; v_kind text; v_id uuid;
begin
  if new.status = 'voided' and old.status is distinct from 'voided' then
    for r in select * from public.purchases where invoice_id = new.id loop
      if r.ingredient_id is not null then
        v_kind := 'ingredient'; v_id := r.ingredient_id;
        select name, current_stock into v_name, v_after from public.ingredients where id = v_id;
      elsif r.supply_id is not null then
        v_kind := 'supply'; v_id := r.supply_id;
        select name, current_stock into v_name, v_after from public.supplies where id = v_id;
      else continue; end if;
      if v_name is null then continue; end if;
      -- الإلغاء بينقص الرصيد بعد هالتريجر بنفس العملية، فنحسب الرصيد بعد الإنقاص
      insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
      values (v_kind, v_id, v_name, -r.quantity, v_after - r.quantity, 'purchase', 'إلغاء فاتورة شراء #' || coalesce(new.doc_no::text, ''));
    end loop;
  end if;
  return new;
end $$;

drop trigger if exists purchases_stock_movement on public.purchases;
create trigger purchases_stock_movement after insert on public.purchases
  for each row execute function public._tg_purchase_line_movement();
drop trigger if exists purchase_invoices_void_movement on public.purchase_invoices;
create trigger purchase_invoices_void_movement after update of status on public.purchase_invoices
  for each row execute function public._tg_purchase_void_movement();
