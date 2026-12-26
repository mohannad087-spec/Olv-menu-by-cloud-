-- إلغاء صنف بدفعة مختلطة. شغّله بعد تعديلات الصلاحيات. ما بيغيّر الفواتير القديمة.
-- بنستبدل جزء التسديد بس ونحافظ على التحقّق والموافقة وقفل السطور وحركة المخزون.
do $patch$
declare
  src text := pg_get_functiondef('public.void_sale_item(uuid,text)'::regprocedure);
  old_block text := substring(src from 'update public[.]sales_entries.*?where id = v_item[.]sale_id;');
  new_block text := $pay$-- olv_void_split_v1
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
   where id = v_item.sale_id;$pay$;
begin
  if strpos(src, new_block) > 0 then return; end if;
  if old_block is null or regexp_replace(old_block, '[[:space:]]+', ' ', 'g') <>
     $old$update public.sales_entries set cash_amount = case when cash_amount > 0 then greatest(cash_amount - v_line_total, 0) else cash_amount end, card_amount = case when card_amount > 0 then greatest(card_amount - v_line_total, 0) else card_amount end, delivery_amount = case when delivery_amount > 0 then greatest(delivery_amount - v_line_total, 0) else delivery_amount end where id = v_item.sale_id;$old$
     or strpos(src, 'where id = v_sale_id for update') = 0
     or strpos(src, 'where id = p_sale_item_id for update') = 0 then
    raise exception 'تعريف إلغاء الصنف مختلف. راجعه قبل تطبيق تعديل الدفع المختلط';
  end if;
  execute replace(src, old_block, new_block);
end;
$patch$;
