begin;
drop trigger guard_staff_charge_void_v1 on public.sales_entries;
drop trigger guard_staff_charge_void_v1 on public.sale_items;
drop trigger guard_staff_charge_void_v1 on public.salary_advances;
drop function public.guard_staff_charge_void_v1();
commit;
