-- Only remove an unused review. Preserve every owner decision.
begin;
set local lock_timeout='5s';
select pg_advisory_xact_lock(535,1);
lock table public.sale_review_events in access exclusive mode;
do $$ begin
 if exists(select from public.sale_review_events) or exists(select from public.sale_review_links)
 or exists(select from public.sale_item_stock_review where owner_decision is not null)
 then raise exception 'توجد قرارات محفوظة، لا يمكن حذف المراجعة'; end if;
end $$;
drop function public.decide_sale_review(uuid,bigint,text,text,boolean);
drop function public.refresh_sale_item_stock_review();
drop function public._legacy_evidence(uuid);
drop table public.sale_review_links,public.sale_review_events,public.sale_item_stock_review;
commit;
