-- Replacement for the uninstalled draft, after stock integrity phase 2.
-- Records review evidence only. No changes to sales, movements, balances or cancellation rules.
begin;
set local lock_timeout='5s';
create table public.sale_item_stock_review (
 sale_item_id uuid primary key references public.sale_items(id) on delete restrict,
 product_name text, sold_at timestamptz not null,
 class text not null check(class in ('before_logging','unique_match','changed_after_sale','ambiguous_duplicate','no_direct_match')),
 movement_count integer not null, evidence jsonb not null, active boolean not null default true,
 revision bigint not null default 1, classified_at timestamptz not null default now(),
 owner_decision text check(owner_decision in ('no_stock_return','manual_adjust','link_movements')),
 decided_by uuid, decided_at timestamptz, note text
);
create table public.sale_review_events (
 id bigint generated always as identity primary key,
 sale_item_id uuid not null references public.sale_item_stock_review on delete restrict,
 revision bigint not null, actor uuid not null, recorded_at timestamptz not null default clock_timestamp(),
 decision text not null, reason text not null, snapshot jsonb not null, unique(sale_item_id,revision)
);
create table public.sale_review_links (
 movement_id uuid primary key references public.stock_movements(id) on delete restrict,
 sale_item_id uuid not null references public.sale_item_stock_review on delete restrict
);
create index sale_review_links_line on public.sale_review_links(sale_item_id);
create index sale_review_queue on public.sale_item_stock_review(active,sold_at desc,sale_item_id);
do $policy$
declare t text;
begin
 foreach t in array array['sale_item_stock_review','sale_review_events','sale_review_links'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy review_read on public.%I for select to authenticated using ((select public.auth_role()) in (''owner'',''manager''))',t);
 end loop;
end $policy$;

create function public._legacy_evidence(target uuid)
returns table(line uuid,label text,sold timestamptz,category text,proof jsonb)
language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$
 with eligible as materialized (
  select i.* from public.sale_items i join public.sales_entries s on s.id=i.sale_id
  where i.stock_v is null and i.status='completed' and s.status='completed' and (target is null or i.id=target)
 ), first_log as (
  select min(created_at) t from public.stock_movements where reason='sale' and delta<0 and note like 'بيع: %'
 ), counts as (
  select created_at,product_name,count(*) n from public.sale_items
  where target is null or created_at in (select created_at from eligible)
  group by 1,2
 ), changes as (
  select distinct row_id from public.audit_log where table_name='sale_items' and op='UPDATE'
  and (target is null or row_id=target::text)
  and exists(select from unnest(array['qty','product_id','product_name','addon_ids','sale_id','created_at','status']) k
   where old_data->k is distinct from new_data->k)
  union select sale_item_id::text from public.sale_edit_log where target is null or sale_item_id=target
 ), moves as (
  select m.created_at,m.note,
   bool_or(m.sale_item_id is not null or m.merge_rate is not null or m.delta>=0 or
     coalesce(i.unit,s.unit) is null) or count(*)<>count(distinct (m.item_kind,m.item_id)) blocked,
   jsonb_agg(jsonb_build_object('id',m.id,'item',m.item_id,'kind',m.item_kind,'name',m.item_name,
    'amount',-m.delta,'current_unit',coalesce(i.unit,s.unit),'rate',m.merge_rate,'linked',m.sale_item_id) order by m.id) details
  from public.stock_movements m
  left join public.ingredients i on m.item_kind='ingredient' and i.id=m.item_id
  left join public.supplies s on m.item_kind='supply' and s.id=m.item_id
  where m.reason='sale' and m.note like 'بيع: %' and (target is null or m.created_at in (select created_at from eligible))
  group by 1,2
 )
 select e.id,e.product_name,e.created_at,
 case when f.t is null or e.created_at<f.t then 'before_logging'
      when m.details is null then 'no_direct_match'
      when c.n>1 then 'ambiguous_duplicate'
      when a.row_id is not null then 'changed_after_sale'
      else 'unique_match' end,
 jsonb_build_object('sale',e.sale_id,'qty',e.qty,'product',e.product_id,'addons',e.addon_ids,
  'changed',a.row_id is not null,'copies',c.n,'blocked',coalesce(m.blocked,true) or e.qty<=0
    or cardinality(coalesce(e.addon_ids,'{}'))>0 or coalesce(e.addons_summary,'')<>''
    or exists(select from public.sale_item_stock l where l.sale_item_id=e.id)
    or exists(select from public.stock_errors x where x.sale_item_id=e.id),
  'moves',coalesce(m.details,'[]'::jsonb))
 from eligible e cross join first_log f left join counts c using(created_at,product_name)
 left join changes a on a.row_id=e.id::text
 left join moves m on m.created_at=e.created_at and m.note='بيع: '||e.product_name
$$;
revoke all on function public._legacy_evidence(uuid) from public,anon,authenticated;

create function public.refresh_sale_item_stock_review() returns integer
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare n integer;
begin
 if public.auth_role() is distinct from 'owner' then raise exception 'للمالك فقط'; end if;
 perform pg_advisory_xact_lock(535,1);
 with src as materialized (select * from public._legacy_evidence(null)),
 retired as (
  update public.sale_item_stock_review r set active=false,revision=revision+1 where active
  and not exists(select from src where line=r.sale_item_id)
 ), changed as (
  insert into public.sale_item_stock_review as r(sale_item_id,product_name,sold_at,class,movement_count,evidence)
  select line,label,sold,category,jsonb_array_length(proof->'moves'),proof from src
  on conflict(sale_item_id) do update set active=true,revision=r.revision+1,classified_at=now(),
    product_name=excluded.product_name,sold_at=excluded.sold_at,class=excluded.class,
    movement_count=excluded.movement_count,evidence=excluded.evidence,
    owner_decision=null,decided_by=null,decided_at=null,note=null
  where not r.active or (r.product_name,r.sold_at,r.class,r.evidence) is distinct from
    (excluded.product_name,excluded.sold_at,excluded.class,excluded.evidence)
 )
 select count(*) into n from src;
 delete from public.sale_review_links l using public.sale_item_stock_review r
 where l.sale_item_id=r.sale_item_id and (not r.active or r.owner_decision is distinct from 'link_movements');
 return n;
end $$;

create function public.decide_sale_review(p_line uuid,p_revision bigint,p_action text,p_reason text,p_verified boolean default false)
returns bigint language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare r public.sale_item_stock_review; fresh record;
begin
 if public.auth_role() is distinct from 'owner' or auth.uid() is null then raise exception 'للمالك فقط'; end if;
 if nullif(btrim(p_reason),'') is null or length(btrim(p_reason)) not between 5 and 1000
    or p_action is null or p_action not in ('no_stock_return','manual_adjust','link_movements') then raise exception 'القرار والسبب مطلوبان'; end if;
 perform pg_advisory_xact_lock_shared(535,1);
 select * into r from public.sale_item_stock_review where sale_item_id=p_line and active for update;
 if not found or p_revision is distinct from r.revision then raise exception 'حدّث المراجعة'; end if;
 perform 1 from public.sales_entries where id=(r.evidence->>'sale')::uuid for share;
 perform 1 from public.sale_items where id=p_line for share;
 perform 1 from public.stock_movements where created_at=r.sold_at and note='بيع: '||r.product_name order by id for share;
 select * into fresh from public._legacy_evidence(p_line);
 if not found or (fresh.label,fresh.sold,fresh.category,fresh.proof) is distinct from
 (r.product_name,r.sold_at,r.class,r.evidence) then raise exception 'تغيّرت الأدلة، أعد التصنيف'; end if;
 delete from public.sale_review_links where sale_item_id=p_line;
 if p_action='link_movements' then
  if r.class<>'unique_match' or (r.evidence->>'blocked')::boolean is not false
    or r.movement_count<1 or p_verified is not true then raise exception 'لا يمكن توثيق الربط'; end if;
  insert into public.sale_review_links(movement_id,sale_item_id)
   select (v->>'id')::uuid,p_line from jsonb_array_elements(r.evidence->'moves') v;
 end if;
 insert into public.sale_review_events(sale_item_id,revision,actor,decision,reason,snapshot)
 values(p_line,r.revision+1,auth.uid(),p_action,btrim(p_reason),to_jsonb(r)||jsonb_build_object('verified',p_verified));
 update public.sale_item_stock_review set owner_decision=p_action,revision=revision+1,decided_by=auth.uid(),
  decided_at=clock_timestamp(),note=btrim(p_reason) where sale_item_id=p_line;
 return r.revision+1;
end $$;
revoke all on function public.refresh_sale_item_stock_review(),public.decide_sale_review(uuid,bigint,text,text,boolean) from public,anon;
grant execute on function public.refresh_sale_item_stock_review(),public.decide_sale_review(uuid,bigint,text,text,boolean) to authenticated;
commit;
