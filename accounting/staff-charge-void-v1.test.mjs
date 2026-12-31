// Run in an isolated directory with @electric-sql/pglite installed.
import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
const run=s=>db.exec(s)
const migration=name=>readFileSync(new URL(name,import.meta.url),'utf8')
await run(`create table sales_entries(id uuid primary key,status text,tab_open boolean default false,cash_amount numeric default 0,card_amount numeric default 0,delivery_amount numeric default 0,notes text);
create table sale_items(id int,sale_id uuid,status text,unit_price numeric,qty numeric,addons_total numeric);
create table salary_advances(id int,sale_id uuid,kind text,amount numeric,paid_at timestamptz,settled_payroll_id uuid,installment numeric);
create function _staff_purchase_lines_checked() returns trigger language plpgsql as $$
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
create trigger staff_purchase_lines_checked before update of qty,unit_price,status on sale_items for each row execute function _staff_purchase_lines_checked();
create function _staff_split_void_checked() returns trigger language plpgsql as $$
begin
  if new.status='voided' and old.status is distinct from 'voided' then
    perform 1 from public.salary_advances where sale_id=old.id and kind='purchase' order by id for update;
    if (select count(*) from public.salary_advances where sale_id=old.id and kind='purchase')>1 then
      raise exception 'ذمة مقسّمة، راجع الأقساط قبل إلغاء الفاتورة';
    end if;
  end if;
  return new;
end $$;
create trigger staff_split_void_checked before update of status on sales_entries for each row execute function _staff_split_void_checked();
create function _tg_void_item_staff_charge() returns trigger language plpgsql as $$
declare
  debt record;
  remaining numeric;
  cancelled numeric;
  balance numeric;
begin
  if new.status <> 'voided' or old.status = 'voided' then return new; end if;
  select id,amount into debt from public.salary_advances where sale_id=new.sale_id and kind='purchase'
    and settled_payroll_id is null and paid_at is null for update;
  if not found then return new; end if;
  if exists (select 1 from public.salary_advances where sale_id=new.sale_id and kind='purchase' and id<>debt.id) then
    raise exception 'ذمة موزعة على أكثر من سجل. راجع التسوية قبل الإلغاء';
  end if;
  select coalesce(sum(round((unit_price+coalesce(addons_total,0))*qty,2)),0) into remaining
    from public.sale_items where sale_id=new.sale_id and status='completed';
  cancelled := round((new.unit_price+coalesce(new.addons_total,0))*new.qty,2);
  if remaining + cancelled <= 0 then return new; end if;
  -- نفس تقريب ردّ الصنف في void_sale_item: حصة الذمة الصافية، لا السعر قبل الخصم.
  balance := debt.amount - round(debt.amount * cancelled / (remaining+cancelled),2);
  if balance <= 0 then
    delete from public.salary_advances where id=debt.id;
  else
    update public.salary_advances set amount=balance where id=debt.id;
  end if;
  return new;
end $$;
create trigger tg_void_item_staff_charge after update of status on sale_items for each row execute function _tg_void_item_staff_charge();
create function _tg_void_staff_charge() returns trigger language plpgsql as $$
begin
  if new.status = 'voided' and old.status is distinct from 'voided' then
    delete from public.salary_advances where sale_id=new.id and kind='purchase'
      and settled_payroll_id is null and paid_at is null;
  end if;
  return new;
end $$;
create trigger tg_void_staff_charge after update of status on sales_entries for each row execute function _tg_void_staff_charge();
insert into sales_entries(id,status) values(gen_random_uuid(),'completed');
insert into sale_items select n,id,'completed',2,1,0 from sales_entries,generate_series(1,2)n;
insert into salary_advances select 1,id,'purchase',3.40 from sales_entries;`)
const cancel="update sales_entries set status='voided'"
const line="update sale_items set status='voided' where id=1"
const pay="update salary_advances set settled_payroll_id=gen_random_uuid()"
const amount=async v=>assert.equal(Number((await db.query('select amount from salary_advances')).rows[0].amount),v)
await run('begin;'+pay+';'+cancel)
await amount(3.4)
await run('rollback')
await run("insert into sales_entries(id,status) values(gen_random_uuid(),'voided');insert into salary_advances select 3,id,'purchase',1 from sales_entries where status='voided'")
await run(migration('schema-staff-charge-void-v1.sql'))
await assert.rejects(run(pay+" where id=3"),{code:'P4101'})
await run("delete from salary_advances where id=3;delete from sales_entries where status='voided';insert into salary_advances select 4,id,'purchase',1 from sales_entries")
for(const op of [cancel,line,'update sale_items set qty=2 where id=1']) await assert.rejects(run(op),/مقسّمة/)
await run("delete from salary_advances where id=4")
for(const sql of [pay,'update salary_advances set paid_at=now()','update salary_advances set installment=1']){
 await run(sql)
 for(const op of [cancel,line]) await assert.rejects(run(op),{code:'P4102'})
 await assert.rejects(run('update sale_items set qty=2 where id=1'),/مراجعة الرواتب/)
 await run('update salary_advances set paid_at=null,settled_payroll_id=null,installment=null')
}
await run('update sale_items set qty=2 where id=1')
await amount(5.1)
await run('update sale_items set unit_price=3 where id=1')
await amount(6.8)
await run(line)
await amount(1.7)
await run(cancel)
assert.equal((await db.query('select * from salary_advances')).rows.length,0)
await assert.rejects(run("insert into salary_advances select 2,id,'purchase',1 from sales_entries"),{code:'P4101'})
await run(migration('rollback-staff-charge-void-v1.sql'))
await db.close()
console.log('PASS')
