-- خصم التأخير: كل بند خصم تأخير بيتربط بيوم الدوام (late_date) حتى ما ينخصم نفس اليوم مرتين
alter table public.payroll_adjustments add column if not exists late_date date;
create unique index if not exists payroll_adjustments_late_day_uq
  on public.payroll_adjustments (profile_id, late_date) where late_date is not null;

-- «سامحه»: يوم تأخير المالك أعفاه من الخصم (ما بيرجع يظهر كاقتراح)
create table if not exists public.late_waivers (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  late_date date not null,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (profile_id, late_date)
);
alter table public.late_waivers enable row level security;
drop policy if exists late_waivers_all on public.late_waivers;
create policy late_waivers_all on public.late_waivers
  for all using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('owner','manager')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('owner','manager')));
