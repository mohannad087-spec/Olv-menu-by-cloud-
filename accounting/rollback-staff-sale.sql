-- Restore the prior POS first. Preserve all recorded sales and charges.
drop function if exists public.record_staff_sale_checked(date,text,jsonb,uuid,text,text,text,text,uuid,numeric,text,numeric);
