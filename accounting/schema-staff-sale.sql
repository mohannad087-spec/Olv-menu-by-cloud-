-- Apply after stock phase 2, before deploying the new POS. Existing sales stay unchanged.
begin;
create function public.record_staff_sale_checked(
  p_entry_date date, p_notes text, p_items jsonb, p_client_ref uuid,
  p_order_type text, p_table_number text, p_customer_phone text, p_customer_name text,
  p_profile_id uuid, p_amount numeric, p_note text, p_fee numeric
) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  actor_role text := public.auth_role();
  sale uuid;
  expected numeric;
begin
  if actor is null or actor_role is null or actor_role not in ('owner','manager','staff') then
    raise exception 'غير مصرّح';
  end if;
  if p_client_ref is null or p_amount is null or not (p_amount > 0 and p_amount <= 1000)
      or p_fee is null or not (p_fee between 0 and 50) then
    raise exception 'بيانات حساب الموظف غير صالحة';
  end if;
  -- Same lock as record_sale. A retry must never attach a debt to an unrelated sale.
  perform pg_advisory_xact_lock(hashtextextended(p_client_ref::text, 0));
  select id into sale from public.sales_entries where client_ref = p_client_ref;
  if found then
    if exists (select 1 from public.sales_entries s join public.salary_advances a on a.sale_id=s.id
      where s.id=sale and s.created_by=actor and a.created_by=actor and a.kind='purchase'
        and a.profile_id=p_profile_id and a.amount=p_amount) then
      return sale;
    end if;
    raise exception 'مرجع بيع مستخدم، راجع الفاتورة قبل إعادة المحاولة';
  end if;
  perform 1 from public.profiles where id=p_profile_id and is_active for share;
  if not found then raise exception 'الموظف غير موجود أو غير فعّال'; end if;
  if actor_role='staff' then perform public.staff_account_approval(); end if;
  sale := public.record_sale(p_entry_date,0,0,0,p_notes,p_items,p_client_ref,
    p_order_type,null,null,p_table_number,p_customer_phone,p_customer_name);
  -- Compare with actual recorded prices including add-ons. Never trust a stale cart.
  select round(round(sum((unit_price+coalesce(addons_total,0))*qty)+p_fee,2)*0.85,2)
    into expected from public.sale_items where sale_id=sale;
  if expected is distinct from p_amount then
    raise exception 'مبلغ ذمة الموظف مختلف، حدّث الأسعار وتأكد من خصم الموظف';
  end if;
  if public.add_staff_charge(p_profile_id,sale,p_amount,p_note) is null then
    raise exception 'تعذّر حفظ ذمة الموظف';
  end if;
  return sale;
end;
$$;
revoke all on function public.record_staff_sale_checked(date,text,jsonb,uuid,text,text,text,text,uuid,numeric,text,numeric) from public, anon;
grant execute on function public.record_staff_sale_checked(date,text,jsonb,uuid,text,text,text,text,uuid,numeric,text,numeric) to authenticated;
commit;
