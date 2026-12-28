-- Optional one-time correction AFTER phase 2. Never run automatically.
-- No stock adjustment: the physical balance was reset after the original purchase.
-- Preserve raw invoice values. The historical pack must not reverse as loose pieces.
do $paper$
declare
  -- Bind verified inputs locally with SET LOCAL inside an explicit transaction.
  sid constant uuid := current_setting('olv.pack_supply')::uuid;
  line_id constant uuid := current_setting('olv.pack_line')::uuid;
  expected_name constant text := current_setting('olv.pack_name');
  expected_day constant date := current_setting('olv.pack_day')::date;
  expected_doc constant bigint := current_setting('olv.pack_doc')::bigint;
  expected_qty constant numeric := current_setting('olv.pack_qty')::numeric;
  expected_price constant numeric := current_setting('olv.pack_price')::numeric;
  expected_total constant numeric := current_setting('olv.pack_total')::numeric;
  units constant integer := current_setting('olv.pack_units')::integer;
  piece_price numeric;
  saved_flag text := current_setting('olv.moving_card_price',true);
  card public.supplies%rowtype;
  line public.purchases%rowtype;
begin
  if units<=1 or expected_qty<=0 or expected_total<=0 or expected_price<=0 then
    raise exception 'بيانات العبوة غير صالحة';
  end if;
  piece_price:=round(expected_total/(expected_qty*units),5);
  if piece_price<=0 or round(piece_price*units*expected_qty,2)<>expected_total then
    raise exception 'التقريب يغيّر إجمالي الفاتورة';
  end if;
  select * into card from public.supplies where id=sid for update;
  if card.name is distinct from expected_name or card.unit is distinct from 'قطعة'
     or card.unit_price is distinct from expected_price
     or card.purchase_unit is distinct from null
     or card.purchase_unit_factor is distinct from null
     or card.price_before_buy is distinct from null
     or card.price_before_buy_unit is distinct from null then
    raise exception 'بطاقة المادة تغيّرت، راجعها أولاً';
  end if;
  select p.* into line from public.purchases p join public.purchase_invoices i on p.invoice_id=i.id
    where p.id=line_id and p.supply_id=sid and p.purchase_date=expected_day
      and p.quantity=expected_qty and p.unit='قطعة' and p.unit_price=expected_price and p.total_amount=expected_total
      and p.stock_factor=1 and p.stock_unit is not distinct from null
      and i.doc_no=expected_doc and i.status='active' for update of p,i;
  if not found or exists(select 1 from public.purchases where supply_id=sid and id<>line_id) then
    raise exception 'راجع فواتير شراء المادة قبل التصحيح';
  end if;
  update public.purchases set stock_unit='عبوة' where id=line_id;
  perform set_config('olv.moving_card_price','1',true);
  update public.supplies set purchase_unit='عبوة', purchase_unit_factor=units,
    unit_price=round(line.total_amount / (line.quantity * units),5),
    price_before_buy=piece_price, price_before_buy_unit='قطعة' where id=sid;
  perform set_config('olv.moving_card_price',coalesce(saved_flag,''),true);
end;
$paper$;
