-- تعريف «الطقم = ورقتين» لورق الشاورما. لا تشغّله إلا بموافقة المالك، وبعد schema-stock-integrity-phase2.sql.
-- ما بيغيّر الرصيد ولا السعر ولا كمية الخصم (كل ساندويش = طقم واحد)، وما بيفترض عدد الأوراق بالعبوة.
update public.supplies set pieces_per_unit = 2
 where id = '873255ae-fadf-4935-b2a8-8bdb8dbddc16' and unit = 'طقم' and pieces_per_unit is null;
