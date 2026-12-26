-- فحص جزء توزيع الدفعة نفسه بعد التحديث بأرقام تجريبية فقط، بدون كتابة فواتير.
do $test$
declare
  src text := pg_get_functiondef('public.void_sale_item(uuid,text)'::regprocedure);
  calc text := substring(src from '-- olv_void_split_v1.*?-- olv_void_split_end');
begin
  if calc is null then raise exception 'تعديل الدفع المختلط مش مركّب'; end if;
  execute replace($suite$
  do $cases$
  declare
    t record;
    v_sale public.sales_entries%rowtype;
    v_line_total numeric;
  begin
    for t in select * from (values
      (6,4,0,0,2,false,4.80,3.20,0,0,2),
      (6,4,0,0,10,false,0,0,0,0,10),
      (6,4,0,2,3,false,4.50,3,0,1.50,2.50),
      (6,4,0,2,12,false,0,0,0,0,10),
      (5,0,0,0,2,false,3,0,0,0,2),
      (0,5,0,0,2,false,0,3,0,0,2),
      (0,0,5,0,2,false,0,0,3,0,2),
      (1,1,1,0,1,false,0.67,0.66,0.67,0,1),
      (0.01,0.01,0,0,0.01,false,0,0.01,0,0,0.01),
      (0,0,0,5,2,false,0,0,0,3,0),
      (0,0,0,0,2,true,0,0,0,0,2)
    ) as x(c,k,d,disc,amount,open_tab,ec,ek,ed,ediscount,net) loop
      v_sale.cash_amount := t.c;
      v_sale.card_amount := t.k;
      v_sale.delivery_amount := t.d;
      v_sale.discount_amount := t.disc;
      v_sale.tab_open := t.open_tab;
      v_line_total := t.amount;
      /*calc*/
      if row(v_sale.cash_amount,v_sale.card_amount,v_sale.delivery_amount,v_sale.discount_amount,v_line_total)
        is distinct from row(t.ec,t.ek,t.ed,t.ediscount,t.net) then
        raise exception 'فشل فحص التوزيع %',t;
      end if;
    end loop;
  end;
  $cases$;
  $suite$, '/*calc*/', calc);
end;
$test$;
