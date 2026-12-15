-- =====================================================================
-- تكامل طلبات (Talabat POS / Restaurant Middleware Integration)
-- يحفظ الطلبات الواردة من طلبات، يربط أصنافها بمنتجات المحاسبة،
-- ويحسب صافي المبلغ تلقائيًا بعد خصم عمولة طلبات عند القبول.
-- آمن للتشغيل أكثر من مرة (idempotent).
-- =====================================================================

-- 1) إعدادات افتراضية لطلبات في app_settings
insert into public.app_settings (key, value) values
  ('talabat_commission_pct', '20'),
  ('talabat_commission_basis', 'items'),
  ('talabat_test_mode', 'true')
on conflict (key) do nothing;

-- 2) جدول الطلبات الواردة من طلبات
create table if not exists public.talabat_orders (
  id uuid primary key default gen_random_uuid(),
  talabat_order_id text not null unique,
  order_code text not null default '',
  vendor_id text,
  expedition_type text not null default 'delivery'
    check (expedition_type in ('delivery', 'pickup')),
  status text not null default 'new'
    check (status in ('new', 'accepted', 'preparing', 'ready', 'picked_up', 'completed', 'rejected', 'cancelled')),
  customer_name text,
  customer_phone text,
  delivery_address text,
  notes text,
  payment_type text not null default 'online',
  currency text not null default 'JOD',
  gross_amount numeric(12,2) not null default 0,
  delivery_fee numeric(12,2) not null default 0,
  commission_pct numeric(6,2) not null default 0,
  commission_amount numeric(12,2) not null default 0,
  net_amount numeric(12,2) not null default 0,
  items jsonb not null default '[]'::jsonb,
  callback_urls jsonb not null default '{}'::jsonb,
  raw_payload jsonb not null default '{}'::jsonb,
  sale_id uuid references public.sales_entries(id) on delete set null,
  reject_reason text,
  ordered_at timestamptz not null default now(),
  accepted_at timestamptz,
  prepared_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists talabat_orders_status_ordered_idx
  on public.talabat_orders (status, ordered_at desc);
create index if not exists talabat_orders_ordered_at_idx
  on public.talabat_orders (ordered_at desc);
create index if not exists talabat_orders_sale_id_idx
  on public.talabat_orders (sale_id)
  where sale_id is not null;

-- 3) ربط أصناف طلبات بمنتجات المحاسبة (منفصل عن products.external_id الخاص بمنيو OLV)
create table if not exists public.talabat_item_map (
  talabat_code text primary key,
  talabat_name text,
  product_id uuid not null references public.products(id) on delete cascade,
  addon_ids uuid[] not null default '{}'::uuid[],
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists talabat_item_map_product_idx
  on public.talabat_item_map (product_id);

-- عمود يربط الطلب بمصروف العمولة (عشان ما ينسجل مرتين)
alter table public.talabat_orders
  add column if not exists commission_expense_id uuid references public.expenses(id) on delete set null;

insert into public.expense_categories (name) values ('عمولة طلبات')
on conflict (name) do nothing;

-- 4) RLS: قراءة للمستخدمين الفعّالين فقط؛ التعديل للربط للمالك/المدير فقط؛
--    والطلبات بتتعدل عبر دالة Webhook (service_role) أو دوال القبول/الحالة المحمية.
alter table public.talabat_orders enable row level security;
alter table public.talabat_item_map enable row level security;

drop policy if exists talabat_orders_select on public.talabat_orders;
create policy talabat_orders_select on public.talabat_orders
  for select to authenticated
  using ((select public.auth_role()) is not null);

drop policy if exists talabat_item_map_select on public.talabat_item_map;
create policy talabat_item_map_select on public.talabat_item_map
  for select to authenticated
  using ((select public.auth_role()) is not null);

drop policy if exists talabat_item_map_write on public.talabat_item_map;
create policy talabat_item_map_write on public.talabat_item_map
  for all to authenticated
  using ((select public.auth_role()) in ('owner', 'manager'))
  with check ((select public.auth_role()) in ('owner', 'manager'));

-- 5) قبول طلب طلبات: البيع بالإجمالي، وعمولة طلبات مصروف منفصل (مش من الدرج)،
--    مع خصم المخزون (الكاسات بتنخصم تلقائياً بتريجر sale_items) وطباعة المطبخ
create or replace function public.accept_talabat_order(
  p_order_id uuid,
  p_entry_date date default null,
  p_commission_pct numeric default null
) returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_role text := public.auth_role();
  v_order public.talabat_orders%rowtype;
  v_basis text;
  v_pct numeric;
  v_gross numeric;
  v_commission numeric;
  v_net numeric;
  v_entry_date date;
  v_client_ref uuid;
  v_sale_id uuid;
  v_item jsonb;
  v_code text;
  v_qty numeric;
  v_note text;
  v_map public.talabat_item_map%rowtype;
  v_product_name text;
  v_unit_price numeric;
  v_addons_summary text;
  v_addons_total numeric;
  v_addon_id uuid;
  v_notes text;
  v_cat uuid;
  v_exp uuid;
  v_unmapped text[] := '{}'::text[];
begin
  if v_role is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;

  select * into v_order
  from public.talabat_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'طلب طلبات غير موجود';
  end if;

  if v_order.status in ('rejected', 'cancelled') then
    raise exception 'ما بنقدر نقبل طلب مرفوض أو ملغى';
  end if;

  -- Idempotency: إذا الطلب انقبل من قبل، بنرجّع نفس البيع بدون تكرار
  if v_order.sale_id is not null then
    return jsonb_build_object(
      'ok', true,
      'already_accepted', true,
      'sale_id', v_order.sale_id,
      'gross_amount', v_order.gross_amount,
      'commission_pct', v_order.commission_pct,
      'commission_amount', v_order.commission_amount,
      'net_amount', v_order.net_amount
    );
  end if;

  if jsonb_typeof(v_order.items) is distinct from 'array' or jsonb_array_length(v_order.items) = 0 then
    raise exception 'الطلب ما فيه أصناف';
  end if;

  -- تحقق أول إن كل أصناف الطلب مربوطة بمنتجات بالمحاسبة
  for v_item in select * from jsonb_array_elements(v_order.items)
  loop
    v_code := coalesce(nullif(trim(v_item->>'code'), ''), nullif(trim(v_item->>'name'), ''));
    v_qty := coalesce((v_item->>'qty')::numeric, 0);
    if v_qty <= 0 or v_qty > 200 then
      raise exception 'كمية غير صالحة بصنف طلبات: %', coalesce(v_item->>'name', v_code, '؟');
    end if;

    select * into v_map
    from public.talabat_item_map
    where talabat_code = v_code;

    if not found or not exists (select 1 from public.products where id = v_map.product_id) then
      v_unmapped := array_append(v_unmapped, coalesce(v_item->>'name', v_code, 'صنف غير معروف'));
    end if;
  end loop;

  if array_length(v_unmapped, 1) > 0 then
    raise exception 'لازم تربط الأصناف التالية بمنتجات المحاسبة أول: %', array_to_string(v_unmapped, '، ');
  end if;

  -- حساب العمولة والصافي
  select value into v_basis from public.app_settings where key = 'talabat_commission_basis';
  v_gross := case
    when coalesce(v_basis, 'items') = 'total'
      then greatest(coalesce(v_order.gross_amount, 0) + coalesce(v_order.delivery_fee, 0), 0)
    else greatest(coalesce(v_order.gross_amount, 0), 0)
  end;

  -- تعديل نسبة العمولة وقت القبول للمالك/المدير فقط؛ الكاشير بياخد النسبة المحفوظة
  if p_commission_pct is not null and v_role not in ('owner', 'manager') then
    raise exception 'تعديل نسبة العمولة للمالك أو المدير فقط';
  end if;
  v_pct := coalesce(p_commission_pct, public.app_setting_num('talabat_commission_pct', 20));
  if v_pct < 0 or v_pct > 100 then
    raise exception 'نسبة عمولة طلبات لازم تكون بين 0 و 100';
  end if;

  v_commission := round(v_gross * v_pct / 100.0, 2);
  v_net := greatest(round(v_gross - v_commission, 2), 0);

  v_entry_date := coalesce(p_entry_date, (now() at time zone 'Asia/Amman')::date);
  if v_role = 'staff' and (v_entry_date < current_date - 2 or v_entry_date > current_date + 1) then
    raise exception 'تاريخ البيع خارج المسموح للكاشير';
  end if;

  -- مرجع فريد ثابت للطلب لمنع أي تسجيل مكرر
  v_client_ref := (
    substr(md5('olv-talabat:' || v_order.talabat_order_id), 1, 8) || '-' ||
    substr(md5('olv-talabat:' || v_order.talabat_order_id), 9, 4) || '-4' ||
    substr(md5('olv-talabat:' || v_order.talabat_order_id), 14, 3) || '-8' ||
    substr(md5('olv-talabat:' || v_order.talabat_order_id), 18, 3) || '-' ||
    substr(md5('olv-talabat:' || v_order.talabat_order_id), 21, 12)
  )::uuid;

  perform pg_advisory_xact_lock(hashtextextended(v_client_ref::text, 0));
  select id into v_sale_id from public.sales_entries where client_ref = v_client_ref;

  if v_sale_id is null then
    v_notes := format(
      'طلبات #%s | إجمالي %s — عمولة طلبات %s%% (%s) مسجّلة كمصروف، صافي %s%s',
      coalesce(nullif(v_order.order_code, ''), left(v_order.talabat_order_id, 8)),
      trim(to_char(v_gross, 'FM999999990.00')),
      trim(to_char(v_pct, 'FM990.##')),
      trim(to_char(v_commission, 'FM999999990.00')),
      trim(to_char(v_net, 'FM999999990.00')),
      case when nullif(trim(v_order.notes), '') is not null then ' — ' || trim(v_order.notes) else '' end
    );

    insert into public.sales_entries (
      entry_date, cash_amount, card_amount, delivery_amount, notes, order_type,
      customer_phone, customer_name, created_by, discount_amount, client_ref
    )
    values (
      v_entry_date, 0, 0, v_gross, left(v_notes, 1000), 'طلبات',
      left(v_order.customer_phone, 30), left(v_order.customer_name, 120),
      auth.uid(), 0, v_client_ref
    )
    returning id into v_sale_id;

    -- إضافة الأصناف وخصم المخزون (نفس منطق record_sale، وتريجر sale_items يسجّل stock_movements)
    for v_item in select * from jsonb_array_elements(v_order.items)
    loop
      v_code := coalesce(nullif(trim(v_item->>'code'), ''), nullif(trim(v_item->>'name'), ''));
      v_qty := (v_item->>'qty')::numeric;
      v_note := left(nullif(trim(v_item->>'note'), ''), 300);

      select * into v_map from public.talabat_item_map where talabat_code = v_code;
      select name, price into v_product_name, v_unit_price from public.products where id = v_map.product_id;

      select string_agg(name, '، '), coalesce(sum(price), 0)
      into v_addons_summary, v_addons_total
      from public.addons
      where id = any(coalesce(v_map.addon_ids, '{}'::uuid[]));

      insert into public.sale_items (
        sale_id, product_id, product_name, qty, unit_price, note, addons_summary, addons_total, addon_ids
      )
      values (
        v_sale_id, v_map.product_id, v_product_name, v_qty, v_unit_price, v_note,
        v_addons_summary, coalesce(v_addons_total, 0), nullif(v_map.addon_ids, '{}'::uuid[])
      );

      update public.ingredients i
      set current_stock = i.current_stock - (pi.quantity * v_qty)
      from public.product_ingredients pi
      where pi.product_id = v_map.product_id and pi.ingredient_id = i.id;

      for v_addon_id in select distinct unnest(coalesce(v_map.addon_ids, '{}'::uuid[]))
      loop
        update public.ingredients i
        set current_stock = i.current_stock - (ai.quantity * v_qty)
        from public.addon_ingredients ai
        where ai.addon_id = v_addon_id and ai.ingredient_id = i.id;
      end loop;
    end loop;

    insert into public.print_jobs (sale_id, job_type)
    values (v_sale_id, 'kitchen'), (v_sale_id, 'receipt');

    -- عمولة طلبات كمصروف عادي بتاريخ البيع (بيتخصمها طلبات من المبلغ، مش من الدرج)
    if v_commission > 0 then
      select id into v_cat from public.expense_categories where name = 'عمولة طلبات';
      insert into public.expenses (expense_date, category_id, amount, description, created_by, payment_type, from_drawer)
      values (v_entry_date, v_cat, v_commission,
              left('عمولة طلبات — طلب #' || coalesce(nullif(v_order.order_code, ''), left(v_order.talabat_order_id, 8)), 300),
              auth.uid(), 'cash', false)
      returning id into v_exp;
    end if;
  end if;

  update public.talabat_orders
  set status = 'accepted',
      commission_pct = v_pct,
      commission_amount = v_commission,
      net_amount = v_net,
      sale_id = v_sale_id,
      commission_expense_id = coalesce(commission_expense_id, v_exp),
      accepted_at = coalesce(accepted_at, now()),
      updated_at = now()
  where id = p_order_id;

  return jsonb_build_object(
    'ok', true,
    'already_accepted', false,
    'sale_id', v_sale_id,
    'gross_amount', v_gross,
    'commission_pct', v_pct,
    'commission_amount', v_commission,
    'net_amount', v_net
  );
end;
$$;

revoke execute on function public.accept_talabat_order(uuid, date, numeric) from public, anon;
grant execute on function public.accept_talabat_order(uuid, date, numeric) to authenticated;

-- 6) تحديث حالة طلب طلبات (تحضير / جاهز / تم التسليم / مرفوض / ملغى)
create or replace function public.set_talabat_order_status(
  p_order_id uuid,
  p_status text,
  p_reason text default null
) returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_role text := public.auth_role();
begin
  if v_role is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if p_status not in ('preparing', 'ready', 'picked_up', 'completed', 'rejected', 'cancelled') then
    raise exception 'حالة طلب غير صالحة';
  end if;

  if p_status in ('rejected', 'cancelled') and exists (
    select 1 from public.talabat_orders where id = p_order_id and sale_id is not null
  ) then
    raise exception 'الطلب مسجّل بيعه بالمبيعات — الغِ البيع من صفحة المبيعات أول';
  end if;

  update public.talabat_orders
  set status = p_status,
      reject_reason = case when p_status in ('rejected', 'cancelled') then left(coalesce(p_reason, reject_reason), 300) else reject_reason end,
      prepared_at = case when p_status = 'ready' then coalesce(prepared_at, now()) else prepared_at end,
      cancelled_at = case when p_status in ('rejected', 'cancelled') then coalesce(cancelled_at, now()) else cancelled_at end,
      updated_at = now()
  where id = p_order_id;

  if not found then
    raise exception 'طلب طلبات غير موجود';
  end if;
end;
$$;

revoke execute on function public.set_talabat_order_status(uuid, text, text) from public, anon;
grant execute on function public.set_talabat_order_status(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
