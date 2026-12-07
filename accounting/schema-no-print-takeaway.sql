-- نسكافيه وكابتشينو: صالة/طاولة/حساب ويتر -> بار، سفري -> الكاشير بس
alter table public.products add column if not exists no_print_takeaway boolean not null default false;

create or replace function public.fan_out_print_job()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_printer record;
  v_item_ids uuid[];
  v_claimed text[];
  v_order_type text;
begin
  if new.printer_id is not null then return new; end if;
  if not exists (select 1 from public.printers) then return new; end if;

  if exists (select 1 from public.sales_entries s where s.id = new.sale_id and s.notes like '%على حساب الموظف%') then
    delete from public.print_jobs where id = new.id;
    return new;
  end if;

  select s.order_type into v_order_type from public.sales_entries s where s.id = new.sale_id;

  if new.job_type = 'receipt' then
    insert into public.print_jobs (sale_id, job_type, printer_id, reprint_reason, reprint_no, reprint_by)
    select new.sale_id, 'receipt', p.id, new.reprint_reason, new.reprint_no, new.reprint_by
    from public.printers p where p.enabled and p.kind = 'receipt';
  else
    select coalesce(array_agg(distinct c), '{}') into v_claimed
    from public.printers p, unnest(p.categories) c
    where p.enabled and p.kind = 'station';

    for v_printer in select * from public.printers where enabled and kind = 'station' order by sort_order loop
      select array_agg(si.id) into v_item_ids
      from public.sale_items si
      left join public.products pr on pr.id = si.product_id
      where si.sale_id = new.sale_id and si.status = 'completed'
        and coalesce(pr.no_kitchen_print, false) = false
        and not (coalesce(pr.no_print_takeaway, false) and coalesce(v_order_type, '') = 'سفري')
        and (
          coalesce(pr.category, '') = any(v_printer.categories)
          or (v_printer.catch_unassigned and not (coalesce(pr.category, '') = any(v_claimed)))
        );
      if v_item_ids is not null then
        insert into public.print_jobs (sale_id, job_type, printer_id, item_ids)
        values (new.sale_id, 'kitchen', v_printer.id, v_item_ids);
      end if;
    end loop;
  end if;

  delete from public.print_jobs where id = new.id;
  return new;
end;
$function$;

update public.products set no_print_takeaway = true where name in ('كابتشينو','نسكافيه');
