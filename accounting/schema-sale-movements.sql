-- المبيعات تنكتب تلقائيًا بسجل الحركات (stock_movements) بسبب «sale»
-- • كل صنف ينباع (record_sale / add_items_to_sale / وجبة موظف): حركة سالبة لكل مادة بالوصفة + الإضافات
-- • إلغاء الصنف: حركة موجبة (بترجّع الرصيد) من _restore_sale_item_stock
-- ما بنلمس دوال البيع: تريجر على sale_items، وتسجيل الحركة داخل begin/exception
-- فلو فشل التسجيل لأي سبب، البيع ما بيتأثر أبدًا.
-- مطبّق على قاعدة البيانات الحيّة 2026-12-11 (المبيعات قبل هالتاريخ ما انضافت).

alter table public.stock_movements drop constraint if exists stock_movements_reason_check;
alter table public.stock_movements add constraint stock_movements_reason_check
  check (reason = any (array['adjust','count','waste','purchase','sale']));

create or replace function public._tg_sale_item_movement() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  begin
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
    select 'ingredient', i.id, i.name, -d.q, i.current_stock - d.q, 'sale', 'بيع: ' || coalesce(new.product_name, '')
    from (
      select x.ingredient_id, sum(x.q) q from (
        select pi.ingredient_id, pi.quantity * new.qty q
          from public.product_ingredients pi where pi.product_id = new.product_id
        union all
        select ai.ingredient_id, ai.quantity * new.qty
          from public.addon_ingredients ai
          where ai.addon_id in (select distinct unnest(coalesce(new.addon_ids, '{}'::uuid[])))
      ) x group by x.ingredient_id
    ) d join public.ingredients i on i.id = d.ingredient_id
    where d.q <> 0;
  exception when others then
    null; -- التسجيل ثانوي: ما بنوقف البيع
  end;
  return new;
end $$;

drop trigger if exists sale_items_stock_movement on public.sale_items;
create trigger sale_items_stock_movement after insert on public.sale_items
  for each row execute function public._tg_sale_item_movement();

-- إلغاء صنف مباع: نفس منطق الإرجاع الأصلي + تسجيل حركة موجبة
create or replace function public._restore_sale_item_stock(p_product_id uuid, p_qty numeric, p_addon_ids uuid[])
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_addon uuid;
begin
  update public.ingredients i
     set current_stock = i.current_stock + (pi.quantity * p_qty)
    from public.product_ingredients pi
   where pi.product_id = p_product_id and pi.ingredient_id = i.id;
  foreach v_addon in array coalesce(p_addon_ids, '{}'::uuid[]) loop
    update public.ingredients i
       set current_stock = i.current_stock + (ai.quantity * p_qty)
      from public.addon_ingredients ai
     where ai.addon_id = v_addon and ai.ingredient_id = i.id;
  end loop;
  begin
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
    select 'ingredient', i.id, i.name, d.q, i.current_stock, 'sale', 'إلغاء بيع: ' || coalesce(pr.name, '')
    from (
      select x.ingredient_id, sum(x.q) q from (
        select pi.ingredient_id, pi.quantity * p_qty q
          from public.product_ingredients pi where pi.product_id = p_product_id
        union all
        select ai.ingredient_id, ai.quantity * p_qty
          from public.addon_ingredients ai
          where ai.addon_id = any (coalesce(p_addon_ids, '{}'::uuid[]))
      ) x group by x.ingredient_id
    ) d join public.ingredients i on i.id = d.ingredient_id
    left join public.products pr on pr.id = p_product_id
    where d.q <> 0;
  exception when others then
    null;
  end;
end $$;
