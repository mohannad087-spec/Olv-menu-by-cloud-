-- Drain pending payments and restore the previous clients first.
-- Retain receipts for reconciliation and safe retries after reinstallation.
drop function if exists public.settle_table_tab_checked(uuid,uuid[],uuid[],numeric,numeric,numeric,date);
