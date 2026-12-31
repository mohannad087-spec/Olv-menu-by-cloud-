import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {BIN,startPg,STAFF} from './db/pg.mjs';
const read=f=>readFileSync(new URL('../accounting/'+f,import.meta.url),'utf8');
test('cash shifts | reconcile, serialize, preserve originals', {skip:!BIN},async ()=>{
 const pg=startPg();
 try{
 const d=pg.db(2);
 d.admin(`create table public.cash_closings(id uuid primary key default gen_random_uuid(),closing_date date,
 opening_balance numeric,expected_closing numeric,actual_closing numeric,difference numeric generated always as (actual_closing-expected_closing) stored,
 notes text,closed_by uuid,created_at timestamptz,cash_sales numeric,cash_out numeric);
 create table public.cash_openings(id uuid primary key default gen_random_uuid(),opening_date date,amount numeric,created_at timestamptz default now());
 insert into public.app_settings(key,value) values('cash_closings_per_day','2') on conflict(key) do update set value='2';
 insert into public.cash_openings(opening_date,amount) values('2030-01-01',10);
 insert into public.sales_entries(entry_date,cash_amount,card_amount,delivery_amount) values('2030-01-01',5,2,3);
 insert into public.expenses(expense_date,amount,from_drawer) values('2030-01-01',1,true);`);
 const schema=read('schema-cash-close.sql'),back=read('rollback-cash-close.sql');
 d.admin(schema);d.admin(back);d.admin(schema);
 const preview=()=>d.run("select cash_shift_preview('2030-01-01')");
 let snap=preview();
 const close=(args="10,1,14,2,3,null",ref=randomUUID())=>"select close_cash_shift('2030-01-01','"+ref+"','"+snap+"',"+args+")";
 assert.throws(()=>d.run(close("10,0,15,2,3,'x'")),/مصروفات/);
 for(const a of ['10,1,13,2,3','10,1,14,1,3','10,1,14,2,0','9,1,13,2,3'])
 assert.throws(()=>d.run(close(a+',null')),/سبب/);
 d.admin("insert into public.sales_entries(entry_date,card_amount) values('2030-01-01',1)");
 assert.throws(()=>d.run(close()),/تغيّرت/);
 snap=preview();
 const args="10,1,14,3,3,null",calls=[close(args),close(args)];
 const results=await Promise.all(calls.map(q=>d.async(q)));
 assert.equal(results.filter(r=>r.ok).length,1,JSON.stringify(results));
 const i=results.findIndex(r=>r.ok),id=results[i].out;
 assert.equal(d.run(calls[i]),id);
 assert.throws(()=>d.run(calls[i].replace('14,3','13,3')),/مرجع/);
 assert.equal(d.admin('select count(*) from cash_shift_entries'),'3');
 for(const op of ['delete from cash_closings','insert into cash_closings default values','update cash_closings set notes=null','select * from cash_sources'])
 assert.throws(()=>d.run(op),/permission denied/);
 const fix="select correct_cash_close('"+id+"',13,'إعادة عد')";
 assert.throws(()=>d.run(fix,STAFF),/للمالك/);
 d.run(fix);assert.throws(()=>d.run(fix),/duplicate/);
 assert.equal(Number(d.admin('select actual_closing from cash_closings')),14);
 snap=preview();assert.equal(JSON.parse(snap).opening,13);
 assert.throws(()=>d.run(close()),/حركات جديدة/);
 d.admin("insert into public.sales_entries(entry_date,cash_amount,created_at) values('2030-01-01',2,now()-interval '1 hour')");
 snap=preview();assert.equal(JSON.parse(snap).pending.cash,2);
 d.run(close("13,0,15,0,0,null"));
 d.admin("update sales_entries set cash_amount=6 where entry_date='2030-01-01' and cash_amount=5");
 assert.equal(JSON.parse(preview()).changed,1);
 assert.throws(()=>d.admin(back),/محفوظة/);
 }finally{pg.stop()}
});
