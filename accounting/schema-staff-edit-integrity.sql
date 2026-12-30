-- Apply after schema-staff-void-net.sql. No backfill. Keep paid and legacy arrangements intact.
begin;
set local lock_timeout='5s';
create function public._staff_purchase_lines_checked() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  debt public.salary_advances%rowtype;
  prior numeric;
  revised numeric;
  other_lines numeric;
  parent public.sales_entries%rowtype;
begin
  if tg_op='INSERT' or new.sale_id is distinct from old.sale_id then
    if exists(select 1 from public.salary_advances where kind='purchase' and sale_id=new.sale_id) then
      raise exception 'لا تضف أصنافاً إلى ذمة قائمة، سجّل طلباً مستقلاً للموظف';
    end if;
    if tg_op='INSERT' then return new; end if;
  end if;
  if (old.sale_id,old.unit_price,old.qty,old.addons_total,old.status)
     is not distinct from (new.sale_id,new.unit_price,new.qty,new.addons_total,new.status) then return new; end if;
  select * into debt from public.salary_advances
   where sale_id=old.sale_id and kind='purchase' order by id limit 1 for update;
  if not found then return new; end if;
  if exists(select 1 from public.salary_advances where kind='purchase' and sale_id=old.sale_id and id<>debt.id) then
    raise exception 'ذمة مقسّمة، راجع الأقساط قبل تعديل الفاتورة';
  end if;
  -- The existing cancellation trigger handles a single debt.
  if new.status='voided' and old.status='completed' then return new; end if;
  if new.sale_id is distinct from old.sale_id or new.status<>'completed' or old.status<>'completed'
     or debt.paid_at is not null or debt.settled_payroll_id is not null or debt.installment is not null then
    raise exception 'تعديل ذمة مسددة أو مقسطة أو نقلها يتطلب مراجعة الرواتب';
  end if;
  select * into parent from public.sales_entries where id=old.sale_id for update;
  select coalesce(sum((unit_price+coalesce(addons_total,0))*qty),0) into other_lines
    from public.sale_items where sale_id=old.sale_id and id<>old.id and status='completed';
  prior:=round(round(other_lines+(old.unit_price+coalesce(old.addons_total,0))*old.qty,2)*0.85,2);
  revised:=round(round(other_lines+(new.unit_price+coalesce(new.addons_total,0))*new.qty,2)*0.85,2);
  if parent.status is distinct from 'completed' or parent.tab_open or
    parent.cash_amount+parent.card_amount+parent.delivery_amount<>0 or
    coalesce(parent.notes,'') like any(array['%بدل توصيل%','%خصم %']) or
    prior is distinct from debt.amount or revised is null or revised<=0 or revised>1000 then
    raise exception 'ذمة غير مطابقة لخصم الموظف، راجع المبلغ قبل تعديل الفاتورة';
  end if;
  if revised<>debt.amount then
    update public.salary_advances set amount=revised where id=debt.id;
  end if;
  return new;
end $$;
revoke execute on function public._staff_purchase_lines_checked() from public,anon,authenticated;
create trigger staff_purchase_lines_checked before insert or update of unit_price,qty,status,sale_id,addons_total
  on public.sale_items for each row execute function public._staff_purchase_lines_checked();

create function public._staff_split_void_checked() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  if new.status='voided' and old.status is distinct from 'voided' then
    perform 1 from public.salary_advances where sale_id=old.id and kind='purchase' order by id for update;
    if (select count(*) from public.salary_advances where sale_id=old.id and kind='purchase')>1 then
      raise exception 'ذمة مقسّمة، راجع الأقساط قبل إلغاء الفاتورة';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public._staff_split_void_checked() from public,anon,authenticated;
create trigger staff_split_void_checked before update of status on public.sales_entries
  for each row execute function public._staff_split_void_checked();
commit;
