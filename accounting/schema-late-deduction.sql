-- خصم التأخير: كل بند خصم تأخير بيتربط بيوم الدوام (late_date) حتى ما ينخصم نفس اليوم مرتين
alter table public.payroll_adjustments add column if not exists late_date date;
create unique index if not exists payroll_adjustments_late_day_uq
  on public.payroll_adjustments (profile_id, late_date) where late_date is not null;
