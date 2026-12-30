-- Restore the previous UI first. Saved cards and recipes are retained.
begin;
set local lock_timeout='5s';
drop function if exists public.save_item_card_checked(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb);
commit;
