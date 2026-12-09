-- «الرفيق أذكى» (assets/bot-smart.js): دوال قراءة بس بتجمّع الأرقام بالسيرفر بدل ما الرفيق يجيب آلاف الأسطر.
-- security invoker = بتشتغل بصلاحيات المستخدم نفسه (RLS بتنطبق). ما بتعدّل ولا شي. آمن تنعاد (create or replace).

-- مبيعات كل صنف بفترة (بدون الأصناف الملغاة ولا البيعات الملغاة)
create or replace function public.bot_item_sales(p_from timestamptz, p_to timestamptz)
returns table(product_id uuid, product_name text, qty numeric, revenue numeric)
language sql stable security invoker set search_path = public as $$
  select i.product_id, max(i.product_name), sum(i.qty), sum(i.qty * (i.unit_price + coalesce(i.addons_total, 0)))
  from sale_items i join sales_entries s on s.id = i.sale_id
  where i.created_at >= p_from and i.created_at < p_to
    and coalesce(i.status, '') <> 'voided' and coalesce(s.status, '') <> 'voided'
  group by i.product_id;
$$;

-- أرقام كل كاشير بفترة: عدد البيعات، الإلغاءات (والمتأخرة بعد 10 دقايق)، الخصومات، الأصناف الملغاة
create or replace function public.bot_cashier_stats(p_from timestamptz, p_to timestamptz)
returns table(user_id uuid, sales int, total numeric, voids int, late_voids int, void_amount numeric,
              discounts int, discount_amount numeric, item_voids int, item_void_amount numeric)
language sql stable security invoker set search_path = public as $$
  with s as (
    select created_by as uid, count(*) filter (where coalesce(status,'') <> 'voided') as sales,
      sum(coalesce(cash_amount,0)+coalesce(card_amount,0)+coalesce(delivery_amount,0)) filter (where coalesce(status,'') <> 'voided') as total,
      count(*) filter (where coalesce(discount_amount,0) > 0 and coalesce(status,'') <> 'voided') as discounts,
      sum(coalesce(discount_amount,0)) filter (where coalesce(status,'') <> 'voided') as discount_amount
    from sales_entries where created_at >= p_from and created_at < p_to group by created_by),
  v as (
    select coalesce(voided_by, created_by) as uid, count(*) as voids,
      count(*) filter (where voided_at - created_at > interval '10 minutes') as late_voids,
      sum(coalesce(cash_amount,0)+coalesce(card_amount,0)+coalesce(delivery_amount,0)) as void_amount
    from sales_entries where status = 'voided' and created_at >= p_from and created_at < p_to group by 1),
  iv as (
    select voided_by as uid, count(*) as item_voids, sum(qty * (unit_price + coalesce(addons_total,0))) as item_void_amount
    from sale_items where status = 'voided' and created_at >= p_from and created_at < p_to and voided_by is not null group by 1)
  select u.uid, coalesce(s.sales,0)::int, coalesce(s.total,0), coalesce(v.voids,0)::int, coalesce(v.late_voids,0)::int, coalesce(v.void_amount,0),
         coalesce(s.discounts,0)::int, coalesce(s.discount_amount,0), coalesce(iv.item_voids,0)::int, coalesce(iv.item_void_amount,0)
  from (select uid from s union select uid from v union select uid from iv) u
  left join s on s.uid = u.uid left join v on v.uid = u.uid left join iv on iv.uid = u.uid
  where u.uid is not null;
$$;

-- مين كان بالدوام (البصمة) لما صار كل إلغاء/عجز/خصم. profile_id null = المجموع الكلي
create or replace function public.bot_staff_exposure(p_from timestamptz, p_to timestamptz)
returns table(profile_id uuid, kind text, n integer, amount numeric, hours numeric)
language sql stable set search_path = public as $$
  with sh as (
    select es.profile_id, tstzrange(es.clock_in, coalesce(es.clock_out, es.clock_in + interval '9 hours')) as r
    from employee_shifts es
    where es.clock_in >= p_from - interval '1 day' and es.clock_in < p_to
      and coalesce(es.clock_out, es.clock_in + interval '9 hours') > es.clock_in),
  ev as (
    select i.id, 'item_void'::text as k, coalesce(i.voided_at, i.created_at) as t, i.qty * (i.unit_price + coalesce(i.addons_total, 0)) as amt
      from sale_items i where i.status = 'voided' and i.created_at >= p_from and i.created_at < p_to
    union all
    select s.id, 'late_void', s.voided_at, coalesce(s.cash_amount,0)+coalesce(s.card_amount,0)+coalesce(s.delivery_amount,0)
      from sales_entries s where s.status = 'voided' and s.voided_at - s.created_at > interval '10 minutes' and s.created_at >= p_from and s.created_at < p_to
    union all
    select s.id, 'discount', s.created_at, s.discount_amount
      from sales_entries s where coalesce(s.discount_amount,0) > 0 and coalesce(s.status,'') <> 'voided' and s.created_at >= p_from and s.created_at < p_to
    union all
    select c.id, 'short', c.created_at, -c.difference
      from cash_closings c where c.difference < -0.5 and c.created_at >= p_from and c.created_at < p_to
    union all
    select s.id, 'sales', s.created_at, coalesce(s.cash_amount,0)+coalesce(s.card_amount,0)+coalesce(s.delivery_amount,0)
      from sales_entries s where coalesce(s.status,'') <> 'voided' and s.created_at >= p_from and s.created_at < p_to),
  per as (
    select distinct sh.profile_id, ev.id, ev.k, ev.amt from ev join sh on sh.r @> ev.t),
  hrs as (
    select sh.profile_id, round(sum(extract(epoch from (upper(sh.r) - lower(sh.r))) / 3600)::numeric, 1) as h from sh
    where lower(sh.r) >= p_from group by 1)
  select per.profile_id, per.k, count(*)::int, round(sum(per.amt), 2), max(hrs.h)
    from per left join hrs on hrs.profile_id = per.profile_id group by per.profile_id, per.k
  union all
  select null, ev.k, count(*)::int, round(sum(ev.amt), 2), null from ev group by ev.k;
$$;

revoke execute on function public.bot_item_sales(timestamptz, timestamptz) from public, anon;
revoke execute on function public.bot_cashier_stats(timestamptz, timestamptz) from public, anon;
grant execute on function public.bot_item_sales(timestamptz, timestamptz) to authenticated;
grant execute on function public.bot_cashier_stats(timestamptz, timestamptz) to authenticated;
revoke execute on function public.bot_staff_exposure(timestamptz, timestamptz) from public, anon;
grant execute on function public.bot_staff_exposure(timestamptz, timestamptz) to authenticated;
