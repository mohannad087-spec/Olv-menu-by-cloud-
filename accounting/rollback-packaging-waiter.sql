-- Restore the previous item card client first.
begin;
set local lock_timeout='5s';
drop trigger if exists check_waiter_meal_line on public.sale_items;
drop function if exists public._check_waiter_meal_line();
drop function if exists public.save_product_packaging_checked(uuid,uuid,numeric,uuid,numeric,text);
commit;
