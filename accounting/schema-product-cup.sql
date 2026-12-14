-- كاسة الصنف: كل صنف ممكن يرتبط بكاسة من «المستلزمات» (مثلاً دبل 8 أو دبل 12 أونصة)
-- • كل وحدة تنباع بتنقص كاسة وحدة من المستلزمات (من تريجر على sale_items، فبتغطي كل طرق البيع)
-- • إلغاء الصنف بيرجّع الكاسة (من _restore_sale_item_stock)
-- • التسجيل داخل begin/exception: لو فشل لأي سبب، البيع ما بيتأثر أبدًا
-- الأصناف اللي ما إلها كاسة مربوطة ما بتخصم شي.

alter table public.products
  add column if not exists cup_supply_id uuid references public.supplies(id) on delete set null;

create or replace function public._tg_sale_item_cup() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  begin
    update public.supplies s
       set current_stock = s.current_stock - new.qty
      from public.products p
     where p.id = new.product_id and p.cup_supply_id = s.id;
  exception when others then
    null;
  end;
  return new;
end $$;

drop trigger if exists sale_items_cup_deduct on public.sale_items;
create trigger sale_items_cup_deduct after insert on public.sale_items
  for each row execute function public._tg_sale_item_cup();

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
  begin
    update public.supplies s
       set current_stock = s.current_stock + p_qty
      from public.products p
     where p.id = p_product_id and p.cup_supply_id = s.id;
  exception when others then
    null;
  end;
end $$;
