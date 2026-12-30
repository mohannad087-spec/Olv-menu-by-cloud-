-- Before first use only. Preserve all receipts and replay keys after use.
begin;
set local lock_timeout='5s';
lock table public.purchase_orders,public.po_requests,public.po_receipts in access exclusive mode;
do $$ begin
 if exists(select from public.po_requests) or exists(select from public.po_receipts)
 then raise exception 'سجل الاستلام مستخدم، يلزم ترحيل يحفظ الروابط';end if;
end $$;
drop trigger reverse_order_receipt on public.purchase_invoices;
drop trigger guard_received_line on public.purchase_order_lines;
drop function public._reverse_order_receipt(),public._guard_received_line(),public.order_remaining(uuid),public.change_order_checked(uuid,text,bigint),public.save_order_checked(uuid,uuid,bigint,uuid,text,jsonb),public.receive_order_checked(uuid,bigint,uuid,uuid,text,date,numeric,text,text,jsonb,numeric,numeric,numeric,boolean,boolean);
drop table public.po_requests, public.po_receipts;
alter table public.purchase_orders drop column receipt_version, drop column partial_receipt;
grant execute on function public.save_purchase_order(uuid,uuid,text,jsonb),public.set_purchase_order_status(uuid,text) to authenticated;
grant delete on public.purchase_order_lines to authenticated;
notify pgrst,'reload schema';
commit;
