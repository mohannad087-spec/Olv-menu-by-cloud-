begin;
set local lock_timeout='2s';
lock table public.cash_closings, public.cash_corrections in access exclusive mode;
do $$ begin
 if exists(select from public.cash_closings where shift_ref is not null) or exists(select from public.cash_corrections)
 then raise exception 'توجد تقفيلات أو تصحيحات محفوظة، يلزم رجوع يحافظ عليها'; end if;
end $$;
drop function public.close_cash_shift,public.correct_cash_close,public.cash_shift_preview;
drop view public.cash_sources;
drop table public.cash_shift_entries,public.cash_corrections;
alter table public.cash_closings drop column shift_ref,drop column shift_check;
grant insert,update,delete,truncate,trigger,references on public.cash_closings to anon,authenticated;
commit;
