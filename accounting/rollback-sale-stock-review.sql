-- يحذف جدول المراجعة ودالته فقط. ما بيلمس sale_items ولا stock_movements ولا الأرصدة.
drop function if exists public.refresh_sale_item_stock_review();
drop table if exists public.sale_item_stock_review;
