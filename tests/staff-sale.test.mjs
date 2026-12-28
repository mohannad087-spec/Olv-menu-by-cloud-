import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BIN,startPg,OWNER,STAFF} from './db/pg.mjs';
const sql=name=>readFileSync(new URL('../accounting/'+name+'-staff-sale.sql',import.meta.url),'utf8');
// Existing POS helpers aren't present in the minimal DB snapshot.
const helpers=`CREATE OR REPLACE FUNCTION public.staff_account_approval()
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text := public.auth_role();
  v_exp timestamptz := now() + interval '3 minutes';
  v_id bigint;
  v_name text;
begin
  if v_role is null or v_role not in ('owner', 'manager', 'staff') then
    raise exception 'غير مصرّح';
  end if;
  if (select count(*) from public.approvals
        where for_user = auth.uid() and kind = 'discount' and approved_by = auth.uid()
          and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'عدد كبير من المبيعات على الحساب بآخر ساعة — بلّغ المدير';
  end if;
  select full_name into v_name from public.profiles where id = auth.uid();
  insert into public.approvals (for_user, kind, approved_by, approved_by_name, expires_at)
  values (auth.uid(), 'discount', auth.uid(), 'حساب موظف (تلقائي)', v_exp)
  returning id into v_id;
  insert into public.audit_log (actor, actor_name, table_name, op, row_id, new_data)
  values (auth.uid(), v_name, 'approvals', 'APPROVE', v_id::text, jsonb_build_object('kind', 'discount', 'via', 'staff_account'));
  return v_exp;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.add_staff_charge(p_profile_id uuid, p_sale_id uuid, p_amount numeric, p_note text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text := public.auth_role();
  v_id uuid;
begin
  if v_role is null then raise exception 'غير مصرّح — سجّل دخول بحساب فعّال'; end if;
  if v_role not in ('owner', 'manager', 'staff') then raise exception 'غير مصرّح'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000 then raise exception 'مبلغ غير صالح'; end if;
  if not exists (select 1 from public.profiles where id = p_profile_id) then raise exception 'الموظف غير موجود'; end if;
  if not exists (
    select 1 from public.sales_entries s
    where s.id = p_sale_id
      and (v_role in ('owner', 'manager') or (s.created_by = auth.uid() and s.created_at > now() - interval '15 minutes'))
  ) then raise exception 'البيعة غير موجودة أو مش إلك'; end if;
  insert into public.salary_advances (profile_id, amount, advance_date, note, created_by, sale_id, kind)
  values (p_profile_id, round(p_amount, 2), current_date, left(p_note, 300), auth.uid(), p_sale_id, 'purchase')
  returning id into v_id;
  return v_id;
end;
$function$
;`;
test('staff sale, charge and stock move commit together',{skip:!BIN},async t=>{
  const pg=startPg();
  try {
    const d=pg.db(2);
    d.admin(helpers);
    d.admin(sql('schema'));
    const call=(ref,amount='1.70',id=STAFF)=>`select public.record_staff_sale_checked(
      current_date,'test','[{"product_id":"00000000-0000-4000-8000-000000000301","qty":1,"addon_ids":[]}]',
      '10000000-0000-4000-8000-00000000000${ref}','سفري',null,null,null,'${id}',${amount},'test',0);`;
    const counts=()=>d.admin("select (select count(*) from sales_entries),(select count(*) from salary_advances),(select count(*) from approvals),(select count(*) from sale_items)");
    const initial=counts();
    const stock=()=>d.admin("select trim_scale(current_stock) from supplies where id='00000000-0000-4000-8000-000000000101'");
    await t.test('reject a stale amount without leaving receipts or approvals',()=>{
      assert.throws(()=>d.run(call(1,'0.01'),STAFF),/مبلغ ذمة/);
      assert.equal(counts(),initial);
      assert.equal(stock(),"100");
    });
    await t.test('failed payroll insert rolls back the sale',()=>{
      d.admin("alter table salary_advances add constraint force_failure check (amount <> 1.70)");
      assert.throws(()=>d.run(call(2),STAFF),/force_failure/);
      assert.equal(counts(),initial);
      assert.equal(stock(),"100");
      d.admin("alter table salary_advances drop constraint force_failure");
    });
    await t.test('two simultaneous sends return one sale, one charge and one approval',async()=>{
      const [a,b]=await Promise.all([d.async(call(3),STAFF),d.async(call(3),STAFF)]);
      assert.ok(a.ok && b.ok,a.err+b.err);
      assert.equal(a.out,b.out);
      assert.equal(counts(),'1|1|1|1');
      assert.equal(stock(),"99");
      assert.equal(d.admin("select count(*) from salary_advances a join sales_entries s on s.id=a.sale_id where a.amount=1.70 and kind='purchase'"),'1');
    });
    await t.test('a retry cannot switch debtor or cashier',()=>{
      assert.throws(()=>d.run(call(3,'1.70',OWNER),STAFF),/مرجع/);
      assert.throws(()=>d.run(call(3),OWNER),/مرجع/);
    });
    await t.test('rollback retains sales and payroll records',()=>{
      const before=counts();
      d.admin(sql('rollback'));
      assert.equal(counts(),before);
      assert.throws(()=>d.run(call(4)),/does not exist/);
    });
  } finally {pg.stop();}
});

import vm from 'node:vm';
import {webcrypto as crypto} from 'node:crypto';
const script=name=>readFileSync(new URL('../accounting/assets/'+name+'.js',import.meta.url),'utf8');
test('staff checkout requires one confirmed RPC, retry keeps ref and cart',async()=>{
  const calls=[];
  const window={crypto,supabaseClient:{rpc:async(name,args)=>{
    calls.push([name,args]);
    return {data:calls.length===1?null:'ok'};
  }}};
  const cart=vm.runInNewContext(script('sale-cart')+';OlvCart',{window,crypto,olvFormatMoney:String});
  cart.add({id:'p',name:'test',price:2},[],1);
  const args={paymentMethod:'staff',staffCharge:{id:STAFF,amount:1.7,note:'test'}};
  await assert.rejects(cart.checkout({...args,staffCharge:null}),/اختار/);
  await assert.rejects(cart.checkout({...args,discountAmount:1}),/خصم/);
  await assert.rejects(cart.checkout(args),/تأكيد/);
  assert.equal(cart.all().length,1);
  await cart.checkout(args);
  assert.equal(cart.all().length,0);
  assert.deepEqual(calls.map(c=>c[0]),['record_staff_sale_checked','record_staff_sale_checked']);
  assert.equal(calls[0][1].p_profile_id,STAFF);
  assert.ok(calls[0][1].p_client_ref);
  assert.equal(calls[0][1].p_client_ref,calls[1][1].p_client_ref);
});
test('staff writes never enter offline queue even on mid-request disconnect',async()=>{
  const window={dispatchEvent(){},addEventListener(){}};
  const localStorage={getItem:()=>null,setItem:()=>assert.fail('queued')};
  vm.runInNewContext(script('offline-queue'),{window,localStorage,CustomEvent:class{},navigator:{},setTimeout,clearTimeout,AbortController,
    fetch:async()=>{throw new TypeError('Failed to fetch')}});
  for(const fn of ['record_staff_sale_checked','add_staff_charge']){
    window.olvMarkOnline();
    for(let i=0;i<2;i++) await assert.rejects(window.olvOfflineFetch('/rest/v1/rpc/'+fn,{method:'POST',body:'{"p_client_ref":"x"}'}),/Failed to fetch/);
    assert.equal(window.olvGetOfflineQueueCount(),0);
    assert.equal(window.olvOfflineStorageError(),'');
  }
});
