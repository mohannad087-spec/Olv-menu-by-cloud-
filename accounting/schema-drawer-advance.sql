-- سلفة درج: الكاشير/المدير بيعطي موظف مبلغ من الدرج. بتنكتب سلفة على الموظف (بتنخصم من راتبه)
-- + مصروف «رواتب وأجور» من الدرج، بنفس العملية. الكاشير ما بيكتب بجدول السلف مباشرة (RLS)، فبيمر من هالدالة.
create or replace function public.add_drawer_advance(p_profile_id uuid, p_amount numeric, p_date date, p_note text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.auth_role();
  v_id uuid;
  v_exp uuid;
  v_name text;
  v_cat uuid;
begin
  if v_role is null or v_role not in ('owner', 'manager', 'staff') then raise exception 'غير مصرّح'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000 then raise exception 'مبلغ غير صالح'; end if;
  select full_name into v_name from profiles where id = p_profile_id;
  if not found then raise exception 'الموظف غير موجود'; end if;
  select id into v_cat from expense_categories where name = 'رواتب وأجور' limit 1;
  insert into expenses (expense_date, category_id, amount, description, payment_type, from_drawer, created_by)
  values (coalesce(p_date, current_date), v_cat, round(p_amount, 2),
          'سلفة ' || coalesce(v_name, '') || ' · من الدرج' || case when nullif(trim(coalesce(p_note, '')), '') is null then '' else ' · ' || left(trim(p_note), 150) end,
          'cash', true, auth.uid())
  returning id into v_exp;
  insert into salary_advances (profile_id, amount, advance_date, note, created_by, kind, pay_source, expense_id)
  values (p_profile_id, round(p_amount, 2), coalesce(p_date, current_date), nullif(trim(coalesce(p_note, '')), ''), auth.uid(), 'advance', 'drawer', v_exp)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.add_drawer_advance(uuid, numeric, date, text) from public, anon;
grant execute on function public.add_drawer_advance(uuid, numeric, date, text) to authenticated;
