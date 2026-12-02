-- نبض الأجهزة (2026-12): تابلت الوايتر بيبعت نبض كل دقيقة، وغرفة المراقبة بتعرض إذا شغّال أو لأ
-- وبتسجّل كل انقطاع (من متى لمتى). الكتابة من الدالة بس، والقراءة لأي حساب فعّال غير الوايتر.
-- قابل للإعادة بدون ضرر.

create table if not exists public.device_heartbeats (
  device text primary key,            -- معرّف حساب الوايتر (auth.uid)
  label text,                         -- اسم الحساب للعرض
  last_seen timestamptz not null default now()
);

create table if not exists public.device_outages (
  id uuid primary key default gen_random_uuid(),
  device text not null,
  label text,
  offline_from timestamptz not null,  -- آخر نبض قبل الانقطاع
  online_at timestamptz not null,     -- أول نبض بعد الرجوع
  created_at timestamptz not null default now()
);
create index if not exists device_outages_online_at_idx on public.device_outages (online_at desc);

alter table public.device_heartbeats enable row level security;
alter table public.device_outages enable row level security;

drop policy if exists device_heartbeats_select on public.device_heartbeats;
create policy device_heartbeats_select on public.device_heartbeats for select using (public.auth_role() is not null);
drop policy if exists device_outages_select on public.device_outages;
create policy device_outages_select on public.device_outages for select using (public.auth_role() is not null);

-- النبض: بيحدّث آخر ظهور، ولو الفجوة عن آخر نبض أكتر من ٣ دقايق بيسجّل انقطاع
create or replace function public.device_heartbeat()
returns timestamptz language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_prev timestamptz;
begin
  if not public._waiter_ok() then raise exception 'غير مصرّح — سجّل دخول بحساب فعّال'; end if;
  select coalesce(nullif(full_name, ''), 'تابلت') into v_name from public.profiles where id = v_uid;
  select last_seen into v_prev from public.device_heartbeats where device = v_uid::text for update;
  if v_prev is not null and now() - v_prev > interval '3 minutes' then
    insert into public.device_outages (device, label, offline_from, online_at)
    values (v_uid::text, v_name, v_prev, now());
  end if;
  insert into public.device_heartbeats (device, label, last_seen)
  values (v_uid::text, v_name, now())
  on conflict (device) do update set last_seen = excluded.last_seen, label = excluded.label;
  return now();
end;
$$;

revoke execute on function public.device_heartbeat() from public, anon;
grant execute on function public.device_heartbeat() to authenticated;
