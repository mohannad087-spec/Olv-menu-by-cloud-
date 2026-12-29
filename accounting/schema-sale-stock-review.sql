-- جدول مراجعة أسطر البيع القديمة (stock_v is null). مسودة: تُطبَّق بعد مرحلة سلامة المخزون 2 وبموافقة المالك.
-- ما بيعدّل sale_items ولا stock_movements ولا الأرصدة. التصنيف قراءة فقط والقرارات تُسجَّل هون.
-- التراجع: rollback-sale-stock-review.sql (بيحذف الجدول والدالة، ما بيلمس أي قيد مالي أو مخزني).
begin;
set local lock_timeout = '5s';

create table if not exists public.sale_item_stock_review (
  sale_item_id uuid primary key references public.sale_items(id) on delete cascade,
  class text not null check (class in ('before_logging','unique_match','changed_after_sale','ambiguous_duplicate','no_direct_match')),
  movement_count integer not null default 0,
  owner_decision text check (owner_decision in ('no_stock_return','manual_adjust','link_movements')),
  decided_by uuid,
  decided_at timestamptz,
  note text,
  classified_at timestamptz not null default now()
);
alter table public.sale_item_stock_review enable row level security;
revoke all on public.sale_item_stock_review from public, anon, authenticated;
grant select on public.sale_item_stock_review to authenticated;
drop policy if exists sale_item_stock_review_read on public.sale_item_stock_review;
create policy sale_item_stock_review_read on public.sale_item_stock_review for select to authenticated
  using (coalesce((select public.auth_role()) in ('owner','manager'), false));

-- يصنّف الأسطر القديمة (بدون سجل خصم أصلي) في فئات. ما بيعدّل غير جدول المراجعة، وما بيكتب فوق قرار المالك.
-- الربط بين الحركة والسطر بنفس التوقيت والاسم بالضبط، ومرفوض لو الاسم والتوقيت لأكتر من سطر أو لو السطر اتغيّر بعد البيع.
create or replace function public.refresh_sale_item_stock_review()
returns integer language plpgsql security definer set search_path = public as $$
declare v_t0 timestamptz; v_n integer;
begin
  if not coalesce(public.auth_role() = 'owner', false) then raise exception 'للمالك فقط'; end if;
  select min(created_at) into v_t0 from public.stock_movements where reason = 'sale';
  with changed as (
    select distinct row_id from public.audit_log
     where table_name = 'sale_items' and op = 'UPDATE'
       and (old_data->>'qty' is distinct from new_data->>'qty'
         or old_data->>'product_id' is distinct from new_data->>'product_id'
         or old_data->>'addon_ids' is distinct from new_data->>'addon_ids'
         or old_data->>'sale_id' is distinct from new_data->>'sale_id')
  ), lines as (
    select si.id, si.created_at, si.product_name from public.sale_items si
      join public.sales_entries s on s.id = si.sale_id and s.status = 'completed'
     where si.stock_v is null and si.status = 'completed'
  ), keyc as (
    select created_at, product_name, count(*) n from public.sale_items
     where v_t0 is not null and created_at >= v_t0 group by 1, 2
  ), mv as (
    select created_at, substring(note from ': (.*)$') pname, count(*) n from public.stock_movements
     where reason = 'sale' and sale_item_id is null and delta < 0 and note like 'بيع:%' group by 1, 2
  )
  insert into public.sale_item_stock_review (sale_item_id, class, movement_count)
  select l.id,
    case when v_t0 is null or l.created_at < v_t0 then 'before_logging'
         when mv.n is null then 'no_direct_match'
         when k.n > 1 then 'ambiguous_duplicate'
         when l.id::text in (select row_id from changed) then 'changed_after_sale'
         else 'unique_match' end,
    coalesce(mv.n, 0)
  from lines l
  left join keyc k on k.created_at = l.created_at and k.product_name = l.product_name
  left join mv on mv.created_at = l.created_at and mv.pname = l.product_name
  on conflict (sale_item_id) do update set class = excluded.class, movement_count = excluded.movement_count, classified_at = now()
    where public.sale_item_stock_review.owner_decision is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.refresh_sale_item_stock_review() from public, anon;
grant execute on function public.refresh_sale_item_stock_review() to authenticated;
commit;
