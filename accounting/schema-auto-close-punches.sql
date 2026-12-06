-- خروج/دخول تلقائي لليوم اللي الموظف نسي فيه البصمة (قاعدة المالك 2026-12-06).
-- اليوم ببصمة وحدة (أو بصمات متقاربة أقل من 30 دقيقة) بيتسكّر لحاله بالبصمة الناقصة التقديرية، حسب معدل الموظف:
--   معدل ساعاته (وسيط آخر 45 يوم دوام كامل) ووقت دخوله وخروجه المعتاد (بنفس منطق الدوام الصباحي/المسائي: كل موظف حسب بصماته).
-- البصمة المضافة source = 'auto' (واجهة الحضور بتعرضها «تلقائي» والمدير بيعدّلها أو بيحذفها).
-- ما بتسكّر غير أيام دوام خلصت (يوم العمل بيبدأ 04:00 عمّان)، ولازم للموظف 5 أيام كاملة على الأقل بآخر 45 يوم.
-- SECURITY INVOKER: RLS (owner/manager) بتنطبق. آمن لإعادة التشغيل. p_dry = true بيرجّع شو رح يسوي بدون ما يكتب.

alter table public.employee_punches drop constraint if exists employee_punches_source_check;
alter table public.employee_punches add constraint employee_punches_source_check
  check (source = any (array['fingerprint'::text, 'manual'::text, 'excluded'::text, 'auto'::text]));

create or replace function public.auto_close_missing_punches(p_from date default null, p_dry boolean default false)
 returns table(profile_id uuid, full_name text, work_date date, kind text, lone_punch timestamptz, est_punch timestamptz, est_hours numeric, typical_hours numeric, flag text)
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_last date := ((now() at time zone 'Asia/Amman') - interval '4 hours')::date - 1; -- آخر يوم دوام خلص
  v_from date := coalesce(p_from, v_last - 10);
begin
  return query
  with hist as (
    select d.profile_id as pid, d.hours as h,
           extract(epoch from (d.first_punch - ((d.work_date + time '04:00') at time zone 'Asia/Amman'))) / 60 as in_min,
           extract(epoch from (d.last_punch  - ((d.work_date + time '04:00') at time zone 'Asia/Amman'))) / 60 as out_min
    from attendance_daily(v_last - 45, v_last) d
    where d.status = 'ok' and d.hours >= 3
      and not exists (select 1 from employee_punches e where e.profile_id = d.profile_id and e.source = 'auto'
                      and ((e.punched_at at time zone 'Asia/Amman') - interval '4 hours')::date = d.work_date)
  ), stat as (
    select pid, count(*) n,
           round((percentile_cont(0.5) within group (order by h))::numeric, 2) med_h,
           percentile_cont(0.5) within group (order by in_min) med_in,
           percentile_cont(0.5) within group (order by out_min) med_out
    from hist join profiles pr on pr.id = hist.pid and coalesce(pr.role, '') <> 'owner'  -- المالك بصماته تجارب/تسجيل، ما بنسكّره
    group by pid having count(*) >= 5
  ), lone as (
    select d.profile_id as pid, d.work_date as wd, d.first_punch as fp, d.last_punch as lp,
           ((d.work_date + time '04:00') at time zone 'Asia/Amman') as ws
    from attendance_daily(v_from, v_last) d
    where d.status = 'missing_exit' or (d.status = 'ignored' and d.punch_count >= 1 and d.punch_count <= 6)
  ), cls as (
    select l.*, s.med_h, s.med_in, s.med_out,
      case when abs(extract(epoch from (l.fp - l.ws)) / 60 - s.med_in) <= abs(extract(epoch from (l.fp - l.ws)) / 60 - s.med_out)
           then 'exit' else 'entry' end as missing   -- 'exit' = الخروج ناقص
    from lone l join stat s on s.pid = l.pid
  ), est as (
    select c.*,
      case when c.missing = 'exit' then least(c.fp + make_interval(secs => c.med_h * 3600), c.ws + interval '24 hours' - interval '1 minute')
           else greatest(c.lp - make_interval(secs => c.med_h * 3600), c.ws) end as est_at
    from cls c
  ), ok as (
    select * from est e
    where abs(extract(epoch from (e.est_at - case when e.missing = 'exit' then e.fp else e.lp end))) >= greatest(30 * 60, 0.8 * e.med_h * 3600)  -- لو التقدير انقصّ كتير عن المعدل (قرب نهاية يوم الدوام) ما بنسكّر ونخلّيها للمدير
  ), ins as (
    insert into employee_punches (profile_id, punched_at, source, note)
    select o.pid, o.est_at, 'auto', case when o.missing = 'exit' then 'خروج تلقائي (تقديري حسب معدل الموظف)' else 'دخول تلقائي (تقديري حسب معدل الموظف)' end
    from ok o where not p_dry
    on conflict do nothing
    returning employee_punches.profile_id as ipid, employee_punches.punched_at as iat
  )
  select o.pid, p.full_name, o.wd,
         case when o.missing = 'exit' then 'خروج تلقائي' else 'دخول تلقائي' end,
         case when o.missing = 'exit' then o.fp else o.lp end,
         o.est_at,
         round((extract(epoch from (case when o.missing = 'exit' then o.est_at - o.fp else o.lp - o.est_at end)) / 3600)::numeric, 2),
         o.med_h,
         case when o.med_h > 12 then 'معدل ساعاته فوق 12 (دوام شفتين؟)' else null end
  from ok o join profiles p on p.id = o.pid
  order by p.full_name, o.wd;
end;
$function$;

revoke all on function public.auto_close_missing_punches(date, boolean) from public, anon;
grant execute on function public.auto_close_missing_punches(date, boolean) to authenticated;
notify pgrst, 'reload schema';
