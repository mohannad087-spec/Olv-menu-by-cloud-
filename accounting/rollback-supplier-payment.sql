-- Restore previous clients before removal. All supplier ledger entries are preserved.
drop function if exists public.pay_supplier_checked(uuid,uuid,uuid,numeric,numeric,text,date,text,boolean);
