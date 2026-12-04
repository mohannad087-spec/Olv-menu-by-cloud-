-- فحص سلسلة حماية المبيعات (record_sale): للقراءة فقط، ما بيغيّر أي شي. آمن تشغّله بأي وقت.
-- بيرجّع صف لكل حماية: ok = true يعني موجودة بالدالة الحالية، false يعني لازم تعيد تشغيل الملف المذكور
-- (بالترتيب المكتوب بـ README → «ترتيب سلسلة حماية المبيعات»).
with f13 as (
  select pg_get_functiondef(p.oid) as def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'record_sale' and p.pronargs = 13
  limit 1
), f12 as (
  select pg_get_functiondef(p.oid) as def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'record_sale' and p.pronargs = 12
  limit 1
)
select * from (
  select 1 as ord, 'نسخة 13 وسيط موجودة (منع تكرار البيع) — schema-sale-idempotency.sql' as check_name,
         exists(select 1 from f13) as ok
  union all
  select 2, 'قفل منع التكرار بالنسخة 13 — schema-sale-idempotency.sql',
         coalesce((select def like '%pg_advisory_xact_lock%' from f13), false)
  union all
  select 3, 'حد المبلغ الزايد — schema-sale-overpay-guard.sql',
         coalesce((select def like '%أكبر بكثير%' from f13), false)
  union all
  select 4, 'سعر الصالة — schema-hall-price.sql',
         coalesce((select def like '%hall_price%' from f13), false)
  union all
  select 5, 'موافقة المدير على الخصم — schema-manager-approval.sql (لازم بعد hall-price)',
         coalesce((select def like '%_consume_approval%' from f13), false)
  union all
  select 6, 'النسخة 12 وسيط (طلبات المنيو) بس بتمرّر للنسخة 13 — schema-sale-overpay-guard.sql',
         coalesce((select def like '%null::uuid%' from f12), false)
) t order by ord;
