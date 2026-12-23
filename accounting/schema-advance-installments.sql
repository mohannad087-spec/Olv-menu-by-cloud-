-- تقسيط السلف (2026-12-23). آمن للتشغيل أكتر من مرة.
-- السلفة بتاخد قسط ثابت لكل راتب (عمود installment). وقت دفع الراتب الصفحة بتنادي split_advance_installment:
-- بتقصّ القسط من السلفة كسلفة جديدة لحالها (بتنسكّر بالدفعة) وبتنقص نفس المبلغ من السلفة الأصلية اللي بتضل مفتوحة.
-- مصروف السلفة (الدرج/نقد/بنك) بينقسم معها (نفس اليوم والمصدر، والمجموع ما بيتغير): كل جزء إله مصروف بقيمته،
-- حتى حذف الباقي أو تغيير مصدره أو تحويله لدفعة ما يمس اللي انخصم.

alter table public.salary_advances add column if not exists installment numeric(10,2);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'salary_advances_installment_chk') then
    alter table public.salary_advances add constraint salary_advances_installment_chk check (installment is null or installment > 0);
  end if;
end $$;

-- تحديد/إلغاء القسط الثابت لسلفة مفتوحة
create or replace function public.set_advance_installment(p_advance uuid, p_installment numeric)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  a salary_advances%rowtype;
begin
  select * into a from salary_advances where id = p_advance for update;
  if not found then raise exception 'السلفة مش موجودة' using errcode = 'P0001'; end if;
  if a.settled_payroll_id is not null or a.paid_at is not null then
    raise exception 'السلفة انسددت' using errcode = 'P0001';
  end if;
  if p_installment is not null and p_installment <= 0 then
    raise exception 'القسط لازم يكون أكبر من صفر' using errcode = '22023';
  end if;
  update salary_advances set installment = p_installment where id = p_advance;
end;
$$;

-- قص قسط من سلفة: بترجع id السلفة الجديدة (القسط). لو القسط >= الباقي بترجع نفس السلفة بدون قص
create or replace function public.split_advance_installment(p_advance uuid, p_part numeric)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  a salary_advances%rowtype;
  v_id uuid;
  v_exp uuid;
begin
  select * into a from salary_advances where id = p_advance for update;
  if not found then raise exception 'السلفة مش موجودة' using errcode = 'P0001'; end if;
  if a.settled_payroll_id is not null or a.paid_at is not null then
    raise exception 'سلفة انسددت أو انحذفت من جهاز ثاني. حدّث الصفحة.' using errcode = 'P0001';
  end if;
  if p_part is null or p_part <= 0 then
    raise exception 'القسط لازم يكون أكبر من صفر' using errcode = '22023';
  end if;
  if p_part >= a.amount then return a.id; end if;
  update salary_advances set amount = amount - p_part where id = a.id;
  if a.expense_id is not null then
    update expenses set amount = amount - p_part where id = a.expense_id and amount > p_part;
    if found then
      insert into expenses (expense_date, category_id, amount, description, payment_type, from_drawer, created_by)
      select expense_date, category_id, p_part, description, payment_type, from_drawer, created_by
        from expenses where id = a.expense_id
      returning id into v_exp;
    end if;
  end if;
  insert into salary_advances (profile_id, amount, advance_date, note, created_by, kind, pay_source, expense_id)
  values (a.profile_id, p_part, a.advance_date,
          trim(coalesce(a.note, '') || ' (قسط من ' || a.amount || ')'), auth.uid(), a.kind, a.pay_source, v_exp)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.set_advance_installment(uuid, numeric) from public, anon;
revoke all on function public.split_advance_installment(uuid, numeric) from public, anon;
grant execute on function public.set_advance_installment(uuid, numeric) to authenticated;
grant execute on function public.split_advance_installment(uuid, numeric) to authenticated;
