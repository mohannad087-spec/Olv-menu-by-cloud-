begin;
set local lock_timeout='2s';
alter table public.cash_closings add column shift_ref uuid unique, add column shift_check jsonb;
revoke insert,update,delete,truncate,trigger,references on public.cash_closings from public,anon,authenticated;

create table public.cash_shift_entries(
 kind text, source_id uuid, closing_id uuid not null references public.cash_closings,
 snapshot jsonb not null, primary key(kind,source_id));
create index cash_shift_entries_close on public.cash_shift_entries(closing_id);
create table public.cash_corrections(
 closing_id uuid primary key references public.cash_closings,
 counted numeric(12,2) not null, reason text not null, actor uuid not null,
 recorded_at timestamptz not null default clock_timestamp());
alter table public.cash_shift_entries enable row level security;
alter table public.cash_corrections enable row level security;
revoke all on public.cash_shift_entries,public.cash_corrections from public,anon,authenticated;
grant select on public.cash_corrections to authenticated;
create policy cash_review on public.cash_corrections for select to authenticated using (public.is_admin());

create view public.cash_sources as
 select 'sale'::text kind,id source_id,entry_date as day,coalesce(settled_at,created_at) stamp,
 cash_amount cash,card_amount card,delivery_amount delivery,0::numeric expense
 from public.sales_entries where status='completed' and not tab_open
 union all
 select 'expense',id,case when settled_at is null then expense_date else (settled_at at time zone 'Asia/Amman')::date end,
 coalesce(settled_at,created_at),0,0,0,amount from public.expenses
 where from_drawer and (payment_type='cash' or settled_at is not null);
revoke all on public.cash_sources from public,anon,authenticated;

create function public.cash_shift_preview(p_day date) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp set timezone='UTC' as $$
declare result jsonb;
begin
 if public.auth_role() is null or auth.uid() is null or p_day is null then raise exception 'غير مسموح'; end if;
 with last_close as (
 select c.*,coalesce(r.counted,c.actual_closing) balance from public.cash_closings c
 left join public.cash_corrections r on r.closing_id=c.id
 where closing_date<=p_day order by closing_date desc,created_at desc,c.id desc limit 1
 ), opening as (
 select * from public.cash_openings where opening_date=p_day order by created_at desc,id desc limit 1
 ), pending as (
 select s.* from public.cash_sources s where day=p_day
 and stamp>coalesce((select max(created_at) from public.cash_closings where closing_date=p_day and shift_ref is null),'-infinity')
 and not exists(select from public.cash_shift_entries e where e.kind=s.kind and e.source_id=s.source_id)
 ), daily as (
 select count(*) n,count(*) filter(where shift_ref is null) legacy,sum(c.difference) original,
 sum(coalesce(r.counted,c.actual_closing)-c.expected_closing) corrected,
 sum((shift_check->>'card')::numeric-(shift_check->>'expected_card')::numeric) card_diff,
 sum((shift_check->>'delivery')::numeric-(shift_check->>'expected_delivery')::numeric) delivery_diff
 from public.cash_closings c left join public.cash_corrections r on r.closing_id=c.id where closing_date=p_day
 ), totals as (
 select count(*) n,count(*) filter(where cash<>0) sales,coalesce(sum(cash),0) cash,
 coalesce(sum(card),0) card,coalesce(sum(delivery),0) delivery,coalesce(sum(expense),0) expense,
 md5(string_agg(to_jsonb(p)::text,',' order by kind,source_id)) version from pending p
 )
 select jsonb_build_object('previous',l.id,'opening_id',o.id,'opening',
 case when o.id is not null and (l.closing_date is distinct from p_day or o.created_at>l.created_at)
 then o.amount else coalesce(l.balance,0) end,
 'limit',case when (select value::text from public.app_settings where key='cash_closings_per_day')='2' then 2 else 1 end,
 'daily',to_jsonb(d),'pending',to_jsonb(t),'changed',(
 select count(*) from public.cash_shift_entries e join public.cash_closings c on c.id=e.closing_id
 left join public.cash_sources s on s.kind=e.kind and s.source_id=e.source_id
 where c.closing_date=p_day and to_jsonb(s) is distinct from e.snapshot))
 into result from daily d cross join totals t left join last_close l on true left join opening o on true;
 return result;
end $$;

create function public.close_cash_shift(p_day date,p_ref uuid,p_preview jsonb,p_open numeric,p_out numeric,
 p_actual numeric,p_card numeric,p_delivery numeric,p_reason text) returns uuid
language plpgsql security definer set search_path=pg_catalog,pg_temp set timezone='UTC' as $$
declare v jsonb; t jsonb; req jsonb; old public.cash_closings; expected numeric; cid uuid; n int;
begin
 if public.auth_role() is null or auth.uid() is null or p_day is null or p_ref is null then raise exception 'غير مسموح'; end if;
 perform pg_advisory_xact_lock(473281,1);
 req:=jsonb_build_object('day',p_day,'preview',p_preview,'opening',p_open,'out',p_out,'actual',p_actual,
 'card',p_card,'delivery',p_delivery,'reason',p_reason);
 select * into old from public.cash_closings where shift_ref=p_ref;
 if found then
  if old.closed_by=auth.uid() and old.shift_check->'request'=req then return old.id; end if;
  raise exception 'مرجع مستخدم';
 end if;
 if exists(select from unnest(array[p_open,p_out,p_actual,p_card,p_delivery]) a
 where a is null or a<0 or a>=10000000000 or a<>round(a,2)) then raise exception 'تأكد من المبالغ'; end if;
 -- Never wait behind a sale. Hold only for the snapshot and insertion.
 lock table public.sales_entries,public.expenses,public.cash_openings in share mode nowait;
 v:=public.cash_shift_preview(p_day); t:=v->'pending';
 if v is distinct from p_preview then raise exception 'تغيّرت الحركات، حدّث الصفحة وراجع الأرقام'; end if;
 if (v#>>'{daily,n}')::int >= (v->>'limit')::int or (t->>'n')::int=0 then raise exception 'بلغت حد التقفيل أو لا توجد حركات جديدة'; end if;
 if p_out<>(t->>'expense')::numeric then raise exception 'سجّل كل مصروفات الدرج قبل التقفيل'; end if;
 expected:=p_open+(t->>'cash')::numeric-p_out;
 if (p_open<>(v->>'opening')::numeric or p_actual<>expected or p_card<>(t->>'card')::numeric
 or p_delivery<>(t->>'delivery')::numeric or (v->>'changed')::int>0)
 and nullif(btrim(p_reason),'') is null then raise exception 'اكتب سبب الفرق أو التغيير'; end if;
 insert into public.cash_closings(closing_date,opening_balance,cash_sales,cash_out,expected_closing,actual_closing,
 notes,closed_by,created_at,shift_ref,shift_check)
 values(p_day,p_open,(t->>'cash')::numeric,p_out,expected,p_actual,p_reason,auth.uid(),clock_timestamp(),p_ref,
 jsonb_build_object('request',req,'card',p_card,'expected_card',t->'card','delivery',p_delivery,'expected_delivery',t->'delivery'))
 returning id into cid;
 insert into public.cash_shift_entries
 select s.kind,s.source_id,cid,to_jsonb(s) from public.cash_sources s where day=p_day
 and stamp>coalesce((select max(created_at) from public.cash_closings where closing_date=p_day and shift_ref is null),'-infinity')
 and not exists(select from public.cash_shift_entries e where e.kind=s.kind and e.source_id=s.source_id);
 get diagnostics n=row_count;
 if n<>(t->>'n')::int then raise exception 'تغيّرت الحركات'; end if;
 return cid;
exception when lock_not_available then raise exception 'في حركة قيد الحفظ، أعد المحاولة';
end $$;

create function public.correct_cash_close(p_id uuid,p_counted numeric,p_reason text) returns void
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if public.auth_role() is distinct from 'owner' or auth.uid() is null or p_counted is null or p_counted<0
 or p_counted>=10000000000 or p_counted<>round(p_counted,2) or nullif(btrim(p_reason),'') is null
 then raise exception 'التصحيح للمالك فقط مع مبلغ وسبب'; end if;
 perform pg_advisory_xact_lock(473281,1);
 insert into public.cash_corrections(closing_id,counted,reason,actor) values(p_id,p_counted,p_reason,auth.uid());
end $$;
revoke execute on function public.cash_shift_preview,public.close_cash_shift,public.correct_cash_close from public,anon;
grant execute on function public.cash_shift_preview,public.close_cash_shift,public.correct_cash_close to authenticated;
commit;
