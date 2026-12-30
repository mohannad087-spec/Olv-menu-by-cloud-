-- Restore the previous UI first. Do not remove protections after posting a linked transaction.
begin;
set local lock_timeout='5s';
lock table public.purchase_returns in access exclusive mode;
do $$ begin
 if exists(select from public.purchase_returns where request_ref is not null) then
  raise exception 'توجد مرتجعات موثقة، يلزم الاحتفاظ بالحماية وسجل الطلبات';
 end if;
end $$;
drop trigger linked_source on public.purchases;
drop trigger linked_invoice on public.purchase_invoices;
drop function public._guard_return_source();
drop function public.cancel_linked_return(uuid,text);
drop function public.record_linked_return(uuid,uuid,date,text,jsonb,numeric);
drop function public.vendor_return_options(uuid);
drop index public.return_active_vendor;
alter table public.purchase_returns drop column request_ref,drop column request_body;
grant execute on function public.record_purchase_return(uuid,date,text,jsonb,numeric), public.void_purchase_return(uuid,text) to authenticated;
commit;
