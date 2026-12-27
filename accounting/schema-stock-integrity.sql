-- ============================================================================
-- سلامة مخزون المستلزمات والتغليف: من البيع للتعديل للتقسيم للإلغاء
-- ----------------------------------------------------------------------------
-- غير مطبّق على القاعدة الحية لحد موافقة المالك. الرجوع: rollback-stock-integrity.sql
--
-- * كل سطر بيع جديد بيحفظ شو انخصم فعلاً وقتها (sale_item_stock): المادة/المستلزم والكمية للوحدة
--   والوحدة ومعامل الشراء والتكلفة. الإلغاء والتعديل بيرجّعوا من هالسجل، مش من الوصفة الحالية.
-- * المبيعات القديمة (قبل هالملف) ما إلها سجل: stock_v فاضي، وبتضل ترجع حسب الوصفة الحالية زي قبل.
-- * خصم المستلزمات صار ينكتب بسجل الحركات ومربوط بسطر البيع.
-- * أخطاء الخصم ما عادت تنبلع: البيع بيكمّل، والخطأ بينكتب بـ stock_errors وبيبين بصفحة «صحة البيانات».
-- * tab_reduce_item (كانت ناقصة بالقاعدة الحية) + حماية من التكرار ومن جهازين بنفس الوقت.
-- ما بيغيّر أي رصيد ولا أي مبلغ قديم. آمن لإعادة التشغيل.
-- شغّله بعد schema-table-split-stock-fix.sql. لا تعيد تشغيل ملفات البيع/الإلغاء القديمة بعده.
-- ============================================================================
begin;
set local lock_timeout = '5s';

-- ---------- 1) الجداول والأعمدة ----------
-- فاضي = سطر قديم بدون سجل استهلاك. القيمة الافتراضية للسطور الجديدة بس (العمود بينضاف بدون تعبئة القديم)
alter table public.sale_items add column if not exists stock_v smallint;
alter table public.sale_items alter column stock_v set default 2;

create table if not exists public.sale_item_stock (
  id bigint generated always as identity primary key,
  sale_item_id uuid not null references public.sale_items(id) on delete cascade,
  item_kind text not null check (item_kind in ('ingredient', 'supply')),
  item_id uuid not null,
  item_name text not null,
  unit text,
  qty_per_unit numeric not null check (qty_per_unit > 0),   -- المخصوم لكل وحدة مباعة وقت البيع
  net_qty numeric not null check (net_qty >= 0),             -- الباقي مخصوم لهلأ (بعد التعديل/الإلغاء/التقسيم)
  unit_cost numeric,                                         -- تكلفة وحدة المخزون وقت البيع
  purchase_unit text,
  purchase_unit_factor numeric,
  created_at timestamptz not null default now(),
  unique (sale_item_id, item_kind, item_id)                  -- بيمنع خصم نفس السطر مرتين
);
create index if not exists sale_item_stock_item_idx on public.sale_item_stock (item_kind, item_id);
alter table public.sale_item_stock enable row level security;
drop policy if exists sale_item_stock_admin_select on public.sale_item_stock;
create policy sale_item_stock_admin_select on public.sale_item_stock for select using ((select public.is_admin()));
revoke all on public.sale_item_stock from anon, authenticated;
grant select on public.sale_item_stock to authenticated;

create table if not exists public.stock_errors (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  sale_item_id uuid,
  context text not null,
  item_name text,
  detail text not null
);
create index if not exists stock_errors_at_idx on public.stock_errors (at desc);
create index if not exists stock_errors_item_idx on public.stock_errors (sale_item_id);
alter table public.stock_errors enable row level security;
drop policy if exists stock_errors_admin_select on public.stock_errors;
create policy stock_errors_admin_select on public.stock_errors for select using ((select public.is_admin()));
revoke all on public.stock_errors from anon, authenticated;
grant select on public.stock_errors to authenticated;

alter table public.stock_movements add column if not exists sale_item_id uuid;
create index if not exists stock_movements_sale_item_idx on public.stock_movements (sale_item_id) where sale_item_id is not null;

alter table public.sale_edit_log add column if not exists client_ref uuid;
create unique index if not exists sale_edit_log_client_ref_key on public.sale_edit_log (client_ref) where client_ref is not null;

-- كم حبة/ورقة بوحدة المخزون الواحدة (مثال: الطقم = ورقتين). فاضي = مش محدّد، وما بنفترض رقم
alter table public.supplies add column if not exists pieces_per_unit numeric(12,3);
alter table public.supplies drop constraint if exists supplies_pieces_per_unit_check;
alter table public.supplies add constraint supplies_pieces_per_unit_check check (pieces_per_unit is null or pieces_per_unit > 0);

-- ---------- 2) دوال داخلية ----------
create or replace function public._stock_error(p_item uuid, p_context text, p_name text, p_detail text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.stock_errors (sale_item_id, context, item_name, detail)
  values (p_item, p_context, p_name, left(coalesce(p_detail, 'خطأ غير معروف'), 500));
exception when others then
  raise warning 'stock_errors: %', sqlerrm; -- آخر حل: بيبين بسجلات الخادم
end $$;

-- البيع: المستلزم بينخصم وينكتب سجله وحركته مع بعض، أو ولا واحد منهم
create or replace function public._tg_sale_item_cup() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  -- تقسيم حساب الطاولة: نفس الصنف بس انتقل لحساب ثاني، مش بيع جديد
  if current_setting('olv.tab_split', true) = '1' then return new; end if;
  begin
    with s as (
      update public.supplies s
         set current_stock = s.current_stock - new.qty
        from public.products p
       where p.id = new.product_id and p.cup_supply_id = s.id
      returning s.*
    ), l as (
      insert into public.sale_item_stock (sale_item_id, item_kind, item_id, item_name, unit, qty_per_unit, net_qty, unit_cost, purchase_unit, purchase_unit_factor)
      select new.id, 'supply', s.id, s.name, s.unit, 1, new.qty, s.unit_price, s.purchase_unit, s.purchase_unit_factor from s
      returning item_id
    )
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note, sale_item_id)
    select 'supply', s.id, s.name, -new.qty, s.current_stock, 'sale', 'بيع: ' || coalesce(new.product_name, ''), new.id
    from s join l on l.item_id = s.id;
  exception when others then
    perform public._stock_error(new.id, 'sale_supply', new.product_name, sqlerrm); -- البيع ما بيوقف، والخطأ بيبين
  end;
  return new;
end $$;

-- البيع: سجل المواد الخام (الخصم نفسه بدالة البيع بنفس العملية، ونفس المعادلة: الوصفة + كل إضافة مرة)
create or replace function public._tg_sale_item_movement() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if current_setting('olv.tab_split', true) = '1' then return new; end if;
  begin
    -- قفل الوصفة لآخر العملية: السجل والخصم لازم يقرأوا نفس الأرقام
    perform 1 from public.product_ingredients where product_id = new.product_id for share;
    perform 1 from public.addon_ingredients where addon_id = any (coalesce(new.addon_ids, '{}'::uuid[])) for share;
    with d as (
      select x.ingredient_id, sum(x.q) q from (
        select pi.ingredient_id, pi.quantity q from public.product_ingredients pi where pi.product_id = new.product_id
        union all
        select ai.ingredient_id, ai.quantity from public.addon_ingredients ai
         where ai.addon_id in (select distinct unnest(coalesce(new.addon_ids, '{}'::uuid[])))
      ) x group by x.ingredient_id having sum(x.q) > 0
    ), l as (
      insert into public.sale_item_stock (sale_item_id, item_kind, item_id, item_name, unit, qty_per_unit, net_qty, unit_cost, purchase_unit, purchase_unit_factor)
      select new.id, 'ingredient', i.id, i.name, i.unit, d.q, d.q * new.qty, i.unit_price, i.purchase_unit, i.purchase_unit_factor
        from d join public.ingredients i on i.id = d.ingredient_id
      returning item_id, net_qty
    )
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note, sale_item_id)
    select 'ingredient', i.id, i.name, -l.net_qty, i.current_stock - l.net_qty, 'sale', 'بيع: ' || coalesce(new.product_name, ''), new.id
      from l join public.ingredients i on i.id = l.item_id;
  exception when others then
    perform public._stock_error(new.id, 'sale_ingredients', new.product_name, sqlerrm);
  end;
  return new;
end $$;

-- مبيعات قديمة بدون سجل: حسب الوصفة الحالية. موجب = رجّع، سالب = اخصم. الخطأ بيوقّف العملية كلها
create or replace function public._restore_sale_item_stock(p_product_id uuid, p_qty numeric, p_addon_ids uuid[])
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_name text;
begin
  select name into v_name from public.products where id = p_product_id;
  with d as (
    select x.ingredient_id, sum(x.q) * p_qty q from (
      select pi.ingredient_id, pi.quantity q from public.product_ingredients pi where pi.product_id = p_product_id
      union all
      -- كل إضافة مرة وحدة، زي ما انخصمت بالبيع
      select ai.ingredient_id, ai.quantity from public.addon_ingredients ai
       where ai.addon_id in (select distinct unnest(coalesce(p_addon_ids, '{}'::uuid[])))
    ) x group by x.ingredient_id
  ), u as (
    update public.ingredients i set current_stock = i.current_stock + d.q
      from d where i.id = d.ingredient_id and d.q <> 0
    returning i.id, i.name, d.q, i.current_stock
  )
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
  select 'ingredient', id, name, q, current_stock, 'sale', 'إلغاء بيع: ' || coalesce(v_name, '') from u;
  with u as (
    update public.supplies s set current_stock = s.current_stock + p_qty
      from public.products p where p.id = p_product_id and p.cup_supply_id = s.id
    returning s.id, s.name, s.current_stock
  )
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
  select 'supply', id, name, p_qty, current_stock, 'sale', 'إلغاء بيع: ' || coalesce(v_name, '') from u;
end $$;

-- تغيير استهلاك سطر بيع: موجب = خصم زيادة، سالب = إرجاع. من السجل المحفوظ وقت البيع.
-- لازم اللي بيناديها يكون قافل سطر البيع. أي خطأ بيرجّع العملية كلها.
create or replace function public._sale_item_stock_change(p_item_id uuid, p_qty numeric, p_note text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  v_item public.sale_items%rowtype;
  r record;
  v_q numeric;
  v_after numeric;
  v_note text;
begin
  if coalesce(p_qty, 0) = 0 then return; end if;
  select * into v_item from public.sale_items where id = p_item_id;
  if v_item.id is null then raise exception 'صنف البيع غير موجود'; end if;
  v_note := left(p_note || ': ' || coalesce(v_item.product_name, ''), 300);

  if v_item.stock_v is null then
    perform public._restore_sale_item_stock(v_item.product_id, -p_qty, v_item.addon_ids);
    return;
  end if;

  for r in select * from public.sale_item_stock where sale_item_id = p_item_id order by item_kind, item_id for update loop
    v_q := r.qty_per_unit * p_qty;
    if r.net_qty + v_q < 0 then
      raise exception 'المخزون: محاولة إرجاع «%» أكثر من المخصوم', r.item_name;
    end if;
    if r.item_kind = 'ingredient' then
      update public.ingredients set current_stock = current_stock - v_q
       where id = r.item_id and unit is not distinct from r.unit returning current_stock into v_after;
    else
      update public.supplies set current_stock = current_stock - v_q
       where id = r.item_id and unit is not distinct from r.unit returning current_stock into v_after;
    end if;
    if not found then
      -- المادة انحذفت أو تغيّرت وحدتها بعد البيع: ما منخمّن تحويل. بينكتب للمراجعة والجرد
      perform public._stock_error(p_item_id, 'unit_changed', r.item_name,
        format('الكمية %s %s ما انحسبت على الرصيد: المادة انحذفت أو وحدتها تغيّرت بعد البيع. راجعها بالجرد', -v_q, coalesce(r.unit, '')));
    else
      insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note, sale_item_id)
      values (r.item_kind, r.item_id, r.item_name, -v_q, v_after, 'sale', v_note, p_item_id);
    end if;
    update public.sale_item_stock set net_qty = net_qty + v_q where id = r.id;
  end loop;

  -- سجل المواد فشل وقت البيع بس الخصم صار: منرجع للوصفة الحالية حتى ما تضيع المواد
  if exists (select 1 from public.stock_errors where sale_item_id = p_item_id and context = 'sale_ingredients')
     and not exists (select 1 from public.sale_item_stock where sale_item_id = p_item_id and item_kind = 'ingredient') then
    with d as (
      select x.ingredient_id, sum(x.q) * p_qty q from (
        select pi.ingredient_id, pi.quantity q from public.product_ingredients pi where pi.product_id = v_item.product_id
        union all
        select ai.ingredient_id, ai.quantity from public.addon_ingredients ai
         where ai.addon_id in (select distinct unnest(coalesce(v_item.addon_ids, '{}'::uuid[])))
      ) x group by x.ingredient_id
    ), u as (
      update public.ingredients i set current_stock = i.current_stock - d.q from d where i.id = d.ingredient_id
      returning i.id, i.name, d.q, i.current_stock
    )
    insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note, sale_item_id)
    select 'ingredient', id, name, -q, current_stock, 'sale', v_note, p_item_id from u;
  end if;
end $$;

revoke all on function public._stock_error(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public._sale_item_stock_change(uuid, numeric, text) from public, anon, authenticated;
revoke all on function public._restore_sale_item_stock(uuid, numeric, uuid[]) from public, anon, authenticated;

-- ---------- 3) الإلغاء: من السجل ----------
-- نفس الدوال الحية بالضبط، والتغيير الوحيد سطر إرجاع المخزون
CREATE OR REPLACE FUNCTION public.void_sale(p_sale_id uuid, p_reason text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
declare
v_role text := public.auth_role();
v_item record;
v_sale record;
v_minutes numeric;
begin
  if v_role is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'سبب الإلغاء مطلوب (3 أحرف على الأقل)';
  end if;
  select * into v_sale from public.sales_entries where id = p_sale_id for update;
  if v_sale.id is null then
    raise exception 'عملية البيع غير موجودة';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'هذه العملية ملغاة أصلًا';
  end if;
  if v_role = 'staff' and not public._consume_approval('void') then
    v_minutes := public.app_setting_num('staff_void_minutes', 10);
    if v_sale.created_by is distinct from auth.uid() and not coalesce(v_sale.tab_open, false) then
      raise exception 'الكاشير يقدر يلغي طلباته هو بس — بلّغ المدير';
    end if;
    if not coalesce(v_sale.tab_open, false) and now() - v_sale.created_at > v_minutes * interval '1 minute' then
      raise exception 'انتهت مدة الإلغاء المسموحة للكاشير (% دقيقة) — بلّغ المدير', v_minutes;
    end if;
  end if;
  for v_item in
  select id, product_id, qty, addon_ids from public.sale_items
    where sale_id = p_sale_id and status = 'completed'
  for update
  loop
    perform public._sale_item_stock_change(v_item.id, -v_item.qty, 'إلغاء بيع');
  end loop;
  update public.print_jobs set status = 'skipped' where sale_id = p_sale_id and status = 'pending';
  update public.sales_entries
    set status = 'voided', void_reason = left(trim(p_reason), 300), voided_at = now(), voided_by = auth.uid()
    where id = p_sale_id;
  perform public._loyalty_apply(
  v_sale.customer_phone, null, -1,
  -(coalesce(v_sale.cash_amount, 0) + coalesce(v_sale.card_amount, 0) + coalesce(v_sale.delivery_amount, 0)),
  -floor(coalesce(v_sale.cash_amount, 0) + coalesce(v_sale.card_amount, 0) + coalesce(v_sale.delivery_amount, 0))::integer
  );
end;
$$;

CREATE OR REPLACE FUNCTION public.void_sale_item(p_sale_item_id uuid, p_reason text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
declare
v_role text := public.auth_role();
v_item record;
v_sale record;
v_line_total numeric;
v_remaining_count int;
v_minutes numeric;
v_sale_id uuid;
begin
  if v_role is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'سبب الإلغاء مطلوب (3 أحرف على الأقل)';
  end if;
  select sale_id into v_sale_id from public.sale_items where id = p_sale_item_id;
  if v_sale_id is null then
    raise exception 'صنف البيع غير موجود';
  end if;
  select * into v_sale from public.sales_entries where id = v_sale_id for update;
  select * into v_item from public.sale_items where id = p_sale_item_id for update;
  if v_item.status = 'voided' then
    raise exception 'هذا الصنف ملغى أصلًا';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'الطلب بالكامل ملغى أصلًا';
  end if;
  if v_role = 'staff' and not public._consume_approval('void') then
    v_minutes := public.app_setting_num('staff_void_minutes', 10);
    if v_sale.created_by is distinct from auth.uid() and not coalesce(v_sale.tab_open, false) then
      raise exception 'الكاشير يقدر يلغي أصناف طلباته هو بس — بلّغ المدير';
    end if;
    if not coalesce(v_sale.tab_open, false) and now() - v_sale.created_at > v_minutes * interval '1 minute' then
      raise exception 'انتهت مدة الإلغاء المسموحة للكاشير (% دقيقة) — بلّغ المدير', v_minutes;
    end if;
  end if;
  perform public._sale_item_stock_change(v_item.id, -v_item.qty, 'إلغاء بيع');
  v_line_total := (v_item.unit_price + coalesce(v_item.addons_total, 0)) * v_item.qty;
  -- olv_void_split_v1
  declare
  paid numeric := v_sale.cash_amount + v_sale.card_amount + v_sale.delivery_amount;
  disc numeric := coalesce(v_sale.discount_amount, 0);
  gross numeric := paid + disc;
  line numeric := least(gross, greatest(0, round(v_line_total, 2)));
  refund numeric;
  cash_part numeric;
  cash_card_part numeric;
  begin
    -- الحساب المفتوح ما عليه دفعة نردّها. سعر الصنف شامل الإضافات والكميّة.
    if not coalesce(v_sale.tab_open, false) and gross > 0 then
      -- حصة الصنف من الخصم بتنقص مع الصنف. آخر إلغاء بياخد الباقي بالضبط.
      refund := round(line * paid / gross, 2);
      if paid > 0 then
        -- منقرّب المجاميع التراكمية حتى ما يضيع قرش أو ينخصم مرتين.
        cash_part := round(refund * v_sale.cash_amount / paid, 2);
        cash_card_part := round(refund * (v_sale.cash_amount + v_sale.card_amount) / paid, 2);
        v_sale.cash_amount := v_sale.cash_amount - cash_part;
        v_sale.card_amount := v_sale.card_amount - (cash_card_part - cash_part);
        v_sale.delivery_amount := v_sale.delivery_amount - (refund - cash_card_part);
      end if;
      v_sale.discount_amount := disc - (line - refund);
      v_line_total := refund;
    end if;
  end;
  -- olv_void_split_end
  update public.sales_entries
    set cash_amount = v_sale.cash_amount,
  card_amount = v_sale.card_amount,
  delivery_amount = v_sale.delivery_amount,
  discount_amount = v_sale.discount_amount
    where id = v_item.sale_id;
  update public.sale_items
    set status = 'voided', void_reason = left(trim(p_reason), 300), voided_at = now(), voided_by = auth.uid()
    where id = p_sale_item_id;
  perform public._loyalty_apply(v_sale.customer_phone, null, 0, -v_line_total, -floor(v_line_total)::integer);
  select count(*) into v_remaining_count from public.sale_items where sale_id = v_item.sale_id and status = 'completed';
  if v_remaining_count = 0 then
    update public.print_jobs set status = 'skipped' where sale_id = v_item.sale_id and status = 'pending';
    update public.sales_entries
      set status = 'voided', void_reason = coalesce(void_reason, 'كل أصناف الطلب أُلغيت فرادى'), voided_at = now(), voided_by = auth.uid()
      where id = v_item.sale_id;
    perform public._loyalty_apply(v_sale.customer_phone, null, -1, 0, 0);
  end if;
end;
$$;

-- ---------- 4) تعديل الكمية ----------
-- تقليل كمية صنف على حساب طاولة مفتوح (شاشة الطاولات). الحساب المفتوح ما عليه دفعة، فالمبالغ والنقاط ما بتتغيّر،
-- والإجمالي والخصم بينحسبوا وقت التسديد من السطور.
-- p_expected_qty: الكمية اللي شافها الجهاز. لو جهاز ثاني غيّرها قبله بيرفض بدل ما يكتب فوقه.
-- p_client_ref: نفس العملية لو انعادت (ضغط مزدوج / مزامنة) بترجع نفس النتيجة بدون تكرار.
drop function if exists public.tab_reduce_item(uuid, numeric, text);
create or replace function public.tab_reduce_item(
  p_sale_item_id uuid, p_new_qty numeric, p_reason text,
  p_expected_qty numeric default null, p_client_ref uuid default null
) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_sale_id uuid;
  v_sale public.sales_entries%rowtype;
  v_item public.sale_items%rowtype;
  v_unit numeric;
  v_log record;
begin
  if public.auth_role() is null then raise exception 'غير مصرّح — سجّل دخول بحساب فعّال'; end if;
  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_client_ref::text, 0));
    select sale_item_id, new_qty into v_log from public.sale_edit_log where client_ref = p_client_ref;
    if found then
      if v_log.sale_item_id is distinct from p_sale_item_id then raise exception 'مرجع العملية مستعمل لصنف ثاني'; end if;
      return jsonb_build_object('qty', v_log.new_qty, 'repeated', true);
    end if;
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'سبب التعديل مطلوب (3 أحرف على الأقل)'; end if;
  -- القفل بنفس ترتيب الإلغاء والتقسيم والتسديد: الطلب أول، بعدين الصنف
  select sale_id into v_sale_id from public.sale_items where id = p_sale_item_id;
  if v_sale_id is null then raise exception 'صنف البيع غير موجود'; end if;
  select * into v_sale from public.sales_entries where id = v_sale_id for update;
  select * into v_item from public.sale_items where id = p_sale_item_id for update;
  if v_sale.id is null or v_item.id is null or v_item.sale_id is distinct from v_sale_id then
    raise exception 'الصنف انتقل لحساب ثاني، حدّث الصفحة';
  end if;
  if v_sale.status is distinct from 'completed' then raise exception 'الطلب ملغى — ما بينعدّل'; end if;
  if not coalesce(v_sale.tab_open, false) then raise exception 'الحساب انسدّد — التعديل لحساب الطاولة المفتوح بس'; end if;
  if v_item.status = 'voided' then raise exception 'الصنف ملغى — ما بينعدّل'; end if;
  if p_expected_qty is not null and p_expected_qty <> v_item.qty then
    raise exception 'الكمية تغيّرت من جهاز ثاني (صارت %)، حدّث الصفحة', trim_scale(v_item.qty);
  end if;
  if p_new_qty is null or p_new_qty <= 0 or p_new_qty >= v_item.qty then
    raise exception 'الكمية الجديدة لازم تكون أقل من الحالية (%) وأكبر من صفر. للإلغاء استخدم «شطب»، وللزيادة «زيد طلب»', trim_scale(v_item.qty);
  end if;

  perform public._sale_item_stock_change(p_sale_item_id, p_new_qty - v_item.qty, 'تقليل كمية');
  update public.sale_items set qty = p_new_qty where id = p_sale_item_id;

  v_unit := v_item.unit_price + coalesce(v_item.addons_total, 0);
  insert into public.sale_edit_log (actor, actor_name, sale_id, sale_item_id, product_name, old_qty, new_qty,
                                    old_unit_price, new_unit_price, old_total, new_total, reason, client_ref)
  values (auth.uid(), (select full_name from public.profiles where id = auth.uid()), v_sale_id, p_sale_item_id,
          v_item.product_name, v_item.qty, p_new_qty, v_item.unit_price, v_item.unit_price,
          v_unit * v_item.qty, v_unit * p_new_qty, left(trim(p_reason), 300), p_client_ref);
  return jsonb_build_object('qty', p_new_qty, 'repeated', false);
end $$;
revoke all on function public.tab_reduce_item(uuid, numeric, text, numeric, uuid) from public, anon;
grant execute on function public.tab_reduce_item(uuid, numeric, text, numeric, uuid) to authenticated;

-- تعديل بعد البيع (المالك/المدير، شاشة المبيعات): زيادة أو تقليل أو سعر. بيخصم/بيرجّع الفرق بس.
-- الخصم بينزل ويطلع بنفس نسبته (نفس قاعدة إلغاء الصنف)، والحساب المفتوح ما بينكتب عليه دفعة.
drop function if exists public.edit_sale_item(uuid, numeric, numeric, text);
create or replace function public.edit_sale_item(
  p_sale_item_id uuid, p_new_qty numeric, p_new_unit_price numeric default null, p_reason text default null,
  p_expected_qty numeric default null, p_client_ref uuid default null
) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  v_sale_id uuid;
  v_sale public.sales_entries%rowtype;
  v_item public.sale_items%rowtype;
  v_new_price numeric;
  v_old_line numeric;
  v_new_line numeric;
  v_delta numeric;
  v_paid numeric;
  v_gross numeric;
  v_line numeric;
  v_change numeric := 0; -- التغيير الفعلي بالمدفوع
  v_cash numeric;
  v_cash_card numeric;
  v_log record;
begin
  if not public.is_admin() then raise exception 'تعديل الفاتورة بعد البيع للمالك والمدير فقط'; end if;
  if p_client_ref is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_client_ref::text, 0));
    select sale_item_id into v_log from public.sale_edit_log where client_ref = p_client_ref;
    if found then
      if v_log.sale_item_id is distinct from p_sale_item_id then raise exception 'مرجع العملية مستعمل لصنف ثاني'; end if;
      return;
    end if;
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'سبب التعديل مطلوب (3 أحرف على الأقل)'; end if;
  if p_new_qty is null or p_new_qty <= 0 or p_new_qty > 1000 then
    raise exception 'الكمية لازم تكون أكبر من صفر (لحذف الصنف استخدم إلغاء الصنف)';
  end if;
  if p_new_unit_price is not null and (p_new_unit_price < 0 or p_new_unit_price > 100000) then raise exception 'سعر غير صالح'; end if;

  select sale_id into v_sale_id from public.sale_items where id = p_sale_item_id;
  if v_sale_id is null then raise exception 'صنف البيع غير موجود'; end if;
  select * into v_sale from public.sales_entries where id = v_sale_id for update;
  select * into v_item from public.sale_items where id = p_sale_item_id for update;
  if v_sale.id is null or v_item.id is null or v_item.sale_id is distinct from v_sale_id then
    raise exception 'الصنف انتقل لحساب ثاني، حدّث الصفحة';
  end if;
  if v_sale.status = 'voided' then raise exception 'الطلب ملغى — ما بينعدّل'; end if;
  if v_item.status = 'voided' then raise exception 'الصنف ملغى — ما بينعدّل'; end if;
  if p_expected_qty is not null and p_expected_qty <> v_item.qty then
    raise exception 'الكمية تغيّرت من جهاز ثاني (صارت %)، حدّث الصفحة', trim_scale(v_item.qty);
  end if;
  v_new_price := coalesce(p_new_unit_price, v_item.unit_price);
  if p_new_qty = v_item.qty and v_new_price = v_item.unit_price then raise exception 'ما في أي تغيير'; end if;

  v_old_line := (v_item.unit_price + coalesce(v_item.addons_total, 0)) * v_item.qty;
  v_new_line := (v_new_price + coalesce(v_item.addons_total, 0)) * p_new_qty;
  v_delta := round(v_new_line, 2) - round(v_old_line, 2);

  perform public._sale_item_stock_change(p_sale_item_id, p_new_qty - v_item.qty, 'تعديل كمية');

  if not coalesce(v_sale.tab_open, false) and v_delta <> 0 then
    v_paid := v_sale.cash_amount + v_sale.card_amount + v_sale.delivery_amount;
    v_gross := v_paid + coalesce(v_sale.discount_amount, 0);
    if v_delta < 0 then
      v_line := least(v_gross, -v_delta);
      if v_gross > 0 then
        v_change := -round(v_line * v_paid / v_gross, 2);
        if v_paid > 0 then
          -- الدفع المختلط بيتوزّع بالتناسب، والتقريب تراكمي حتى ما يضيع قرش
          v_cash := round(-v_change * v_sale.cash_amount / v_paid, 2);
          v_cash_card := round(-v_change * (v_sale.cash_amount + v_sale.card_amount) / v_paid, 2);
          v_sale.cash_amount := v_sale.cash_amount - v_cash;
          v_sale.card_amount := v_sale.card_amount - (v_cash_card - v_cash);
          v_sale.delivery_amount := v_sale.delivery_amount - (-v_change - v_cash_card);
        end if;
        v_sale.discount_amount := coalesce(v_sale.discount_amount, 0) - (v_line + v_change);
      end if;
    else
      -- الزيادة بنفس نسبة الخصم، وعلى قناة الدفع الأكبر
      v_change := case when v_gross > 0 then round(v_delta * v_paid / v_gross, 2) else v_delta end;
      v_sale.discount_amount := coalesce(v_sale.discount_amount, 0) + (v_delta - v_change);
      if v_sale.cash_amount >= v_sale.card_amount and v_sale.cash_amount >= v_sale.delivery_amount then
        v_sale.cash_amount := v_sale.cash_amount + v_change;
      elsif v_sale.card_amount >= v_sale.delivery_amount then
        v_sale.card_amount := v_sale.card_amount + v_change;
      else
        v_sale.delivery_amount := v_sale.delivery_amount + v_change;
      end if;
    end if;
    update public.sales_entries
       set cash_amount = v_sale.cash_amount, card_amount = v_sale.card_amount,
           delivery_amount = v_sale.delivery_amount, discount_amount = v_sale.discount_amount
     where id = v_sale_id;
    perform public._loyalty_apply(v_sale.customer_phone, null, 0, v_change, trunc(v_change)::integer);
  end if;

  update public.sale_items set qty = p_new_qty, unit_price = v_new_price where id = p_sale_item_id;

  insert into public.sale_edit_log (actor, actor_name, sale_id, sale_item_id, product_name, old_qty, new_qty,
                                    old_unit_price, new_unit_price, old_total, new_total, reason, client_ref)
  values (auth.uid(), (select full_name from public.profiles where id = auth.uid()), v_sale_id, p_sale_item_id,
          v_item.product_name, v_item.qty, p_new_qty, v_item.unit_price, v_new_price, v_old_line, v_new_line,
          left(trim(p_reason), 300), p_client_ref);
end $$;
revoke all on function public.edit_sale_item(uuid, numeric, numeric, text, numeric, uuid) from public, anon;
grant execute on function public.edit_sale_item(uuid, numeric, numeric, text, numeric, uuid) to authenticated;

-- ---------- 5) تقسيم الحساب: السجل بينتقل مع الكمية ----------
create or replace function public.split_table_tab(p_sale_id uuid, p_items jsonb)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_sale public.sales_entries%rowtype;
  v_new uuid;
  v_el jsonb;
  v_item public.sale_items%rowtype;
  v_qty numeric;
  v_left numeric;
  v_nid uuid;
begin
  if public.auth_role() is null then
    raise exception 'غير مصرّح — سجّل دخول بحساب فعّال';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'اختار الأصناف اللي بدك تفصلها';
  end if;

  select * into v_sale from public.sales_entries
   where id = p_sale_id and tab_open and status = 'completed' for update;
  if v_sale.id is null then
    raise exception 'الحساب انسدّد أو انلغى قبل، حدّث الصفحة';
  end if;

  -- الحساب الجديد: نسخة من الأساسي بدون دفع، والأرقام بتتعيّن لحالها
  insert into public.sales_entries
  select (jsonb_populate_record(null::public.sales_entries,
            to_jsonb(v_sale) - 'id' - 'doc_no' - 'order_no' - 'client_ref'
            || jsonb_build_object('id', gen_random_uuid(), 'cash_amount', 0, 'card_amount', 0, 'delivery_amount', 0, 'discount_amount', 0,
                                  'cash_received', null, 'change_due', null, 'tab_open', true))).*
  returning id into v_new;

  for v_el in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_el->>'qty')::numeric;
    select * into v_item from public.sale_items
     where id = (v_el->>'id')::uuid and sale_id = p_sale_id and status <> 'voided' for update;
    if v_item.id is null then
      raise exception 'في صنف مش من هالحساب أو انشطب، حدّث الصفحة';
    end if;
    if v_qty is null or v_qty <= 0 or v_qty > v_item.qty then
      raise exception 'كميّة غير صالحة لـ %', v_item.product_name;
    end if;
    if v_qty = v_item.qty then
      update public.sale_items set sale_id = v_new where id = v_item.id;
    else
      update public.sale_items set qty = qty - v_qty where id = v_item.id;
      v_nid := gen_random_uuid();
      perform set_config('olv.tab_split', '1', true);
      insert into public.sale_items
      select (jsonb_populate_record(null::public.sale_items,
                to_jsonb(v_item) || jsonb_build_object('id', v_nid, 'sale_id', v_new, 'qty', v_qty))).*;
      perform set_config('olv.tab_split', '0', true);
      -- المخصوم ما بيتغيّر: حصة الكمية المنقولة من السجل بتروح مع السطر الجديد
      insert into public.sale_item_stock (sale_item_id, item_kind, item_id, item_name, unit, qty_per_unit, net_qty, unit_cost, purchase_unit, purchase_unit_factor)
      select v_nid, item_kind, item_id, item_name, unit, qty_per_unit, qty_per_unit * v_qty, unit_cost, purchase_unit, purchase_unit_factor
        from public.sale_item_stock where sale_item_id = v_item.id;
      update public.sale_item_stock set net_qty = net_qty - qty_per_unit * v_qty where sale_item_id = v_item.id;
      insert into public.stock_errors (sale_item_id, context, item_name, detail)
      select v_nid, context, item_name, 'منسوخ مع تقسيم الحساب: ' || detail
        from public.stock_errors where sale_item_id = v_item.id and context = 'sale_ingredients' limit 1;
    end if;
  end loop;

  select coalesce(sum(qty), 0) into v_left from public.sale_items where sale_id = p_sale_id and status <> 'voided';
  if v_left <= 0 then
    raise exception 'اخترت كل الحساب — استخدم «حاسب الطاولة» عادي';
  end if;

  return v_new;
end;
$$;

-- ---------- 6) دمج المواد/المستلزمات: السجل بيلحق المادة الجديدة ----------
create or replace function public._merge_sale_item_stock(p_kind text, p_from uuid, p_into uuid, p_rate numeric, p_name text, p_unit text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  update public.sale_item_stock t
     set qty_per_unit = t.qty_per_unit + f.qty_per_unit * p_rate, net_qty = t.net_qty + f.net_qty * p_rate
    from public.sale_item_stock f
   where f.item_kind = p_kind and f.item_id = p_from
     and t.item_kind = p_kind and t.item_id = p_into and t.sale_item_id = f.sale_item_id;
  delete from public.sale_item_stock f
   where f.item_kind = p_kind and f.item_id = p_from
     and exists (select 1 from public.sale_item_stock t where t.item_kind = p_kind and t.item_id = p_into and t.sale_item_id = f.sale_item_id);
  update public.sale_item_stock
     set item_id = p_into, item_name = p_name, unit = p_unit,
         qty_per_unit = qty_per_unit * p_rate, net_qty = net_qty * p_rate, unit_cost = unit_cost / p_rate,
         purchase_unit = null, purchase_unit_factor = null
   where item_kind = p_kind and item_id = p_from;
end $$;
revoke all on function public._merge_sale_item_stock(text, uuid, uuid, numeric, text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.merge_supplies(p_from uuid, p_into uuid, p_rate numeric DEFAULT 1)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
declare
f record; t record; v_moved numeric; n_prod int := 0; n_pur int := 0;
begin
  if not public.is_owner() then raise exception 'دمج المستلزمات لصاحب المطعم فقط'; end if;
  if p_from is null or p_into is null or p_from = p_into then raise exception 'اختر مستلزمين مختلفين'; end if;
  if p_rate is null or p_rate <= 0 or p_rate > 100000 then raise exception 'معامل التحويل غير صالح'; end if;
  select * into f from public.supplies where id = p_from for update;
  select * into t from public.supplies where id = p_into for update;
  if f.id is null or t.id is null then raise exception 'مستلزم غير موجود'; end if;
  v_moved := round(coalesce(f.current_stock, 0) * p_rate, 3);
  update public.products set cup_supply_id = p_into where cup_supply_id = p_from;
  get diagnostics n_prod = row_count;
  update public.purchases set supply_id = p_into where supply_id = p_from;
  get diagnostics n_pur = row_count;
  update public.purchase_order_lines set supply_id = p_into where supply_id = p_from;
  delete from public.supplier_items s where s.supply_id = p_from
    and exists (select 1 from public.supplier_items x where x.supplier_id = s.supplier_id and x.supply_id = p_into);
  update public.supplier_items set supply_id = p_into where supply_id = p_from;
  update public.item_barcodes set item_id = p_into where item_kind = 'supply' and item_id = p_from;
  update public.stock_movements set item_id = p_into, item_name = t.name where item_kind = 'supply' and item_id = p_from;
  perform public._merge_sale_item_stock('supply', p_from, p_into, p_rate, t.name, t.unit);
  update public.supplies set
  current_stock = coalesce(current_stock, 0) + v_moved,
  unit_price = case when coalesce(unit_price, 0) > 0 then unit_price when coalesce(f.unit_price, 0) > 0 then f.unit_price / p_rate else unit_price end,
  low_stock_threshold = greatest(coalesce(low_stock_threshold, 0), round(coalesce(f.low_stock_threshold, 0) * p_rate, 3))
    where id = p_into;
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
  select 'supply', p_into, t.name, v_moved, current_stock, 'adjust', left('دمج «' || f.name || '» بهالمستلزم', 300)
    from public.supplies where id = p_into;
  delete from public.supplies where id = p_from;
  return jsonb_build_object('from', f.name, 'into', t.name, 'stock_moved', v_moved, 'recipes', n_prod, 'purchases', n_pur);
end $$;

CREATE OR REPLACE FUNCTION public.merge_ingredients(p_from uuid, p_into uuid, p_rate numeric DEFAULT 1)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
declare
f record; t record; r record; v_moved numeric;
n_prod int := 0; n_add int := 0; n_pur int := 0;
begin
  if not public.is_owner() then raise exception 'دمج المواد لصاحب المطعم فقط'; end if;
  if p_from is null or p_into is null or p_from = p_into then raise exception 'اختر مادتين مختلفتين'; end if;
  if p_rate is null or p_rate <= 0 or p_rate > 100000 then raise exception 'معامل التحويل غير صالح'; end if;
  select * into f from public.ingredients where id = p_from for update;
  select * into t from public.ingredients where id = p_into for update;
  if f.id is null or t.id is null then raise exception 'مادة غير موجودة'; end if;
  if coalesce(f.menu_enabled, false) then raise exception 'المادة «%» عليها بطاقة منيو، فك الربط أول', f.name; end if;
  v_moved := round(coalesce(f.current_stock, 0) * p_rate, 3);
  for r in select * from public.product_ingredients where ingredient_id = p_from loop
    if exists (select 1 from public.product_ingredients where product_id = r.product_id and ingredient_id = p_into) then
      update public.product_ingredients set quantity = quantity + r.quantity * p_rate where product_id = r.product_id and ingredient_id = p_into;
      delete from public.product_ingredients where id = r.id;
    else
      update public.product_ingredients set ingredient_id = p_into, quantity = r.quantity * p_rate where id = r.id;
    end if;
    n_prod := n_prod + 1;
  end loop;
  for r in select * from public.addon_ingredients where ingredient_id = p_from loop
    if exists (select 1 from public.addon_ingredients where addon_id = r.addon_id and ingredient_id = p_into) then
      update public.addon_ingredients set quantity = quantity + r.quantity * p_rate where addon_id = r.addon_id and ingredient_id = p_into;
      delete from public.addon_ingredients where id = r.id;
    else
      update public.addon_ingredients set ingredient_id = p_into, quantity = r.quantity * p_rate where id = r.id;
    end if;
    n_add := n_add + 1;
  end loop;
  update public.purchases set ingredient_id = p_into where ingredient_id = p_from;
  get diagnostics n_pur = row_count;
  update public.purchase_order_lines set ingredient_id = p_into where ingredient_id = p_from;
  delete from public.supplier_items s where s.ingredient_id = p_from
    and exists (select 1 from public.supplier_items x where x.supplier_id = s.supplier_id and x.ingredient_id = p_into);
  update public.supplier_items set ingredient_id = p_into where ingredient_id = p_from;
  update public.item_barcodes set item_id = p_into where item_kind = 'ingredient' and item_id = p_from;
  update public.stock_movements set item_id = p_into, item_name = t.name where item_kind = 'ingredient' and item_id = p_from;
  perform public._merge_sale_item_stock('ingredient', p_from, p_into, p_rate, t.name, t.unit);
  update public.ingredients set
  current_stock = coalesce(current_stock, 0) + v_moved,
  unit_price = case when coalesce(unit_price, 0) > 0 then unit_price when coalesce(f.unit_price, 0) > 0 then f.unit_price / p_rate else unit_price end,
  low_stock_threshold = greatest(coalesce(low_stock_threshold, 0), round(coalesce(f.low_stock_threshold, 0) * p_rate, 3))
    where id = p_into;
  insert into public.stock_movements (item_kind, item_id, item_name, delta, stock_after, reason, note)
  select 'ingredient', p_into, t.name, v_moved, current_stock, 'adjust', left('دمج «' || f.name || '» بهالمادة', 300)
    from public.ingredients where id = p_into;
  delete from public.ingredients where id = p_from;
  return jsonb_build_object('from', f.name, 'into', t.name, 'stock_moved', v_moved, 'recipes', n_prod + n_add, 'purchases', n_pur);
end $$;

-- ---------- 7) إلغاء فاتورة شراء: التكلفة بترجع لآخر شراء مدفوع، مش لبضاعة مجانية (كانت تصفّر التكلفة) ----------
CREATE OR REPLACE FUNCTION public.void_purchase_invoice(p_invoice_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
  SET search_path TO 'public'
AS $$
declare
v_inv record;
v_p record;
begin
  if not public.is_owner() then
    raise exception 'إلغاء فاتورة مشتريات لصاحب المطعم فقط';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'سبب الإلغاء مطلوب (3 أحرف على الأقل)';
  end if;
  -- قفل الفاتورة حتى ضغطتين متزامنتين ما يرجّعوا المخزون مرتين
  select * into v_inv from public.purchase_invoices where id = p_invoice_id for update;
  if v_inv.id is null then raise exception 'الفاتورة غير موجودة'; end if;
  if v_inv.status = 'voided' then raise exception 'هذه الفاتورة ملغاة أصلًا'; end if;
  update public.purchase_invoices
    set status = 'voided', void_reason = left(trim(p_reason), 300), voided_by = auth.uid(), voided_at = now(), expense_id = null
    where id = p_invoice_id;
  for v_p in select * from public.purchases where invoice_id = p_invoice_id loop
    -- التكلفة بترجع لآخر شراء فعّال لنفس الصنف (أو بتضل زي ما هي لو ما في غيره)
    if v_p.ingredient_id is not null then
      update public.ingredients i
        set current_stock = i.current_stock - v_p.quantity,
      unit_price = coalesce((
      select p.unit_price from public.purchases p
        left join public.purchase_invoices pi on pi.id = p.invoice_id
        where p.ingredient_id = v_p.ingredient_id and p.invoice_id is distinct from p_invoice_id
        and (p.invoice_id is null or pi.status = 'active') and p.unit_price > 0
        order by p.purchase_date desc, p.created_at desc limit 1
      ), i.unit_price)
        where i.id = v_p.ingredient_id;
    elsif v_p.supply_id is not null then
      update public.supplies s
        set current_stock = s.current_stock - v_p.quantity,
      unit_price = coalesce((
      select p.unit_price from public.purchases p
        left join public.purchase_invoices pi on pi.id = p.invoice_id
        where p.supply_id = v_p.supply_id and p.invoice_id is distinct from p_invoice_id
        and (p.invoice_id is null or pi.status = 'active') and p.unit_price > 0
        order by p.purchase_date desc, p.created_at desc limit 1
      ), s.unit_price)
        where s.id = v_p.supply_id;
    end if;
  end loop;
  delete from public.supplier_transactions where invoice_id = p_invoice_id;
  if v_inv.expense_id is not null then
    delete from public.expenses where id = v_inv.expense_id;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
