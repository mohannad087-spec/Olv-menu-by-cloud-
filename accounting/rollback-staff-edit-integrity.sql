begin;
set local lock_timeout='5s';
drop trigger if exists staff_purchase_lines_checked on public.sale_items;
drop trigger if exists staff_split_void_checked on public.sales_entries;
drop function if exists public._staff_purchase_lines_checked();
drop function if exists public._staff_split_void_checked();
commit;
