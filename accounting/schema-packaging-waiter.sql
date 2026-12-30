-- Apply after stock phase 2 and waiter menu filtering. No historical rewrites.
begin;
set local lock_timeout='5s';
create function public.save_product_packaging_checked(
 p_product uuid,p_expected_supply uuid,p_expected_qty numeric,
 p_supply uuid,p_qty numeric,p_unit text
) returns uuid language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
 card public.products%rowtype;
 actual_unit text;
 saved text:=current_setting('olv.supply_merge',true);
begin
 if public.is_admin() is not true then raise exception 'غير مصرّح'; end if;
 if p_qty is null or not (p_qty>0 and p_qty<100000000000 and round(p_qty,3)=p_qty)
    or (p_supply is null and p_qty<>1) then raise exception 'كمية التغليف غير صالحة'; end if;
 select * into card from public.products where id=p_product for update;
 if not found then raise exception 'البطاقة غير موجودة'; end if;
 if p_supply is not null then
   select unit into actual_unit from public.supplies where id=p_supply for share;
   if not found or actual_unit is distinct from p_unit then raise exception 'تغيّرت وحدة التغليف، حدّث البطاقة'; end if;
 end if;
 if card.cup_supply_id is not distinct from p_supply and card.supply_qty=p_qty then return p_product; end if;
 if card.cup_supply_id is distinct from p_expected_supply or card.supply_qty is distinct from p_expected_qty then
   raise exception 'تغيّر التغليف من جهاز آخر، حدّث البطاقة';
 end if;
 -- The reset trigger must not replace an explicitly chosen quantity equal to the previous one.
 perform set_config('olv.supply_merge','1',true);
 update public.products set cup_supply_id=p_supply,supply_qty=p_qty where id=p_product
   returning * into card;
 if not found or card.cup_supply_id is distinct from p_supply or card.supply_qty is distinct from p_qty then
   raise exception 'لم يتأكد حفظ التغليف';
 end if;
 perform set_config('olv.supply_merge',coalesce(saved,''),true);
 return p_product;
end $$;
revoke all on function public.save_product_packaging_checked(uuid,uuid,numeric,uuid,numeric,text) from public,anon;
grant execute on function public.save_product_packaging_checked(uuid,uuid,numeric,uuid,numeric,text) to authenticated;

-- Check new waiter lines only. Already accepted retries never insert a second row.
create function public._check_waiter_meal_line() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 card public.products%rowtype;
begin
 if current_setting('olv.waiter_rpc',true) is distinct from '1' or coalesce(cardinality(new.addon_ids),0)=0 then
   return new;
 end if;
 select * into card from public.products where id=new.product_id for share;
 if not found or exists (
   select 1 from public.addons a where a.id=any(new.addon_ids) and a.is_meal and
    not coalesce(a.is_active and ((a.id=card.meal_addon_id and card.meal_price>0)
      or (a.id=card.double_addon_id and card.double_meal_price>0)),false)
 ) then raise exception 'خيار الوجبة تغيّر، حدّث منيو الويتر وراجع الطلب'; end if;
 return new;
end $$;
revoke all on function public._check_waiter_meal_line() from public,anon,authenticated;
create trigger check_waiter_meal_line before insert on public.sale_items
 for each row execute function public._check_waiter_meal_line();
commit;
