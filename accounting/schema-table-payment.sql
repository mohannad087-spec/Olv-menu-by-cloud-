-- Install after phase 2 and before updating checkout clients. Existing payments are untouched.
begin;
create table if not exists public.tab_payment_receipts (
  payment_ref uuid primary key,
  actor uuid not null,
  request jsonb not null,
  sale_id uuid not null,
  recorded_at timestamptz not null default now()
);
alter table public.tab_payment_receipts enable row level security;
revoke all on public.tab_payment_receipts from public, anon, authenticated;

create function public.settle_table_tab_checked(p_payment_ref uuid,p_sale_ids uuid[],
  p_client_refs uuid[],p_cash numeric,p_card numeric,p_discount numeric,p_entry_date date)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare
  who uuid := auth.uid();
  req jsonb := jsonb_build_array(p_sale_ids,p_client_refs,p_cash,p_card,p_discount,p_entry_date);
  prior public.tab_payment_receipts%rowtype;
  ids uuid[] := coalesce(p_sale_ids,'{}'::uuid[]);
  ref uuid;
  matches uuid[];
  target uuid;
  total numeric;
begin
  if who is null or public.auth_role() is null then raise exception 'غير مصرّح'; end if;
  if p_payment_ref is null or p_entry_date is null or p_cash is null or p_card is null
     or p_discount is null or array_position(ids,null) is not null then
    raise exception 'بيانات التسديد ناقصة';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_payment_ref::text, 51));
  select * into prior from public.tab_payment_receipts where payment_ref=p_payment_ref;
  if found then
    if prior.actor<>who or prior.request<>req then
      raise exception 'مرجع التسديد مرتبط بعملية مختلفة، راجع الفاتورة';
    end if;
    return prior.sale_id;
  end if;
  foreach ref in array coalesce(p_client_refs,'{}'::uuid[]) loop
    select array_agg(x.id) into matches from (
      select s.id from public.sales_entries s where s.client_ref=ref
      union select a.sale_id from public.sale_additions a where a.client_ref=ref
    ) x;
    if cardinality(matches) is distinct from 1 then
      raise exception 'تعذّر مطابقة كل الطلبات المحلية، راجع المزامنة قبل التسديد';
    end if;
    ids:=array_append(ids,matches[1]);
  end loop;
  select array_agg(distinct x order by x) into ids from unnest(ids) x;
  if ids is null then raise exception 'الحساب فاضي'; end if;
  -- The original function locks all sales, checks permissions and posts the receipt.
  target:=public.settle_table_tab(ids,p_cash,p_card,p_discount,p_entry_date);
  select round(sum((unit_price+coalesce(addons_total,0))*qty),2) into total
    from public.sale_items where sale_id=target and status='completed';
  if total is distinct from p_cash+p_card+p_discount then
    raise exception 'مجموع الدفعة لا يطابق الحساب، راجع المبلغ';
  end if;
  insert into public.tab_payment_receipts(payment_ref,actor,request,sale_id)
    values(p_payment_ref,who,req,target);
  return target;
end;
$$;
revoke all on function public.settle_table_tab_checked(uuid,uuid[],uuid[],numeric,numeric,numeric,date) from public,anon;
grant execute on function public.settle_table_tab_checked(uuid,uuid[],uuid[],numeric,numeric,numeric,date) to authenticated;
commit;
