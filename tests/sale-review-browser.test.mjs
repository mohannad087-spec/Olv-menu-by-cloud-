import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {BIN,startPg,OWNER,STAFF} from './db/pg.mjs';
const read=n=>readFileSync(new URL('../accounting/'+n,import.meta.url),'utf8');
const chrome=process.env.CHROME_BIN||'google-chrome';

// Render the actual inline UI offline. Replace network/auth with fixture rows from local PostgreSQL.
// Replay the browser's submitted parameters against that same database.
async function exercise(role,row){
 const $=s=>document.querySelector(s);
 const check=(v,name)=>{if(!v)throw Error(name)};
 const calls=[];
 window.olvRequireAuth=async()=>true;
 window.olvRole=role;
 window.supabaseClient={
  from:()=>new Proxy({},{get:(_,key)=>key==='then'?resolve=>resolve({count:row?1:0,data:row?[row]:[]}):()=>window.supabaseClient.from()}),
  rpc:async(name,args)=>{calls.push({name,args});return {data:args.p_revision+1}}
 };
 window.addEventListener('load',async()=>{
  try{
   if(role==='staff'){
    check(!$('#rows article')&&$('#controls').hidden&&$('#msg').textContent.includes('للمالك'),'staff visibility');
   }else{
    check($('article')&&$('#rows').textContent.includes(row.product_name),'card');
    $('summary').click();
    check($('details').open,'open');
    check($('#refresh').hidden===(role!=='owner'),'refresh');
    check(document.documentElement.scrollWidth<=innerWidth,'overflow');
    if(role==='manager')check(!$('form'),'manager write');
    else{
     const select=$('form select');
     select.value='link_movements';
     select.dispatchEvent(new Event('change'));
     check(select.value==='link_movements','eligible');
     $('textarea').value='fixture evidence';
     check(!$('form').checkValidity(),'required evidence');
     $('form input').click();
     check($('form').checkValidity(),'valid decision');
     $('form button').click();
     await new Promise(resolve=>setTimeout(resolve,30));
     check(calls.length===1&&$('#msg').textContent.includes('تم توثيق'),'receipt');
    }
   }
   document.body.textContent='PASS536:'+encodeURIComponent(JSON.stringify(calls));
  }catch(e){document.body.textContent='FAIL536:'+e.message}
 });
}
test('Chrome review UI with isolated phase 2 PostgreSQL fixtures',{skip:!process.env.GITHUB_ACTIONS&&!process.env.CHROME_BIN},async t=>{
 assert.ok(BIN);
 const pg=startPg(),dir=mkdtempSync(join(tmpdir(),'review-browser-'));
 try{
  const d=pg.db(2),manager=randomUUID();
  d.admin(read('schema-sale-stock-review.sql'));
  d.admin(`insert into profiles(id,role,full_name) values ('${manager}','manager','fixture')`);
  d.run(`select place_table_order(current_date,1.5,null,'[{"product_id":"00000000-0000-4000-8000-000000000302","qty":1,"addon_ids":[]}]','${randomUUID()}','1')`);
  d.admin('delete from sale_item_stock;update sale_items set stock_v=null;update stock_movements set sale_item_id=null');
  assert.equal(d.run('select refresh_sale_item_stock_review()'),'1');
  const snapshot=()=>d.admin(['sale_items','stock_movements','ingredients','supplies'].map(x=>'select jsonb_agg(to_jsonb(t) order by id) from '+x+' t').join(';'));
  const before=snapshot();
  const html=read('sale-stock-review.html').replace(/<script src="[^"]+"><\/script>/g,'');
  assert.ok(!html.includes('<script src'));
  for(const [role,user,width] of [['staff',STAFF,390],['manager',manager,1200],['owner',OWNER,390]]){
   await t.test(role+' in Chrome',()=>{
    const row=JSON.parse(d.run("select coalesce((select to_jsonb(r) from sale_item_stock_review r limit 1),'null'::jsonb)",user));
    assert.equal(!!row,role!=='staff');
    const bootstrap='('+exercise.toString()+')('+JSON.stringify(role)+','+JSON.stringify(row).replaceAll('<','\\u003c')+');';
    const file=join(dir,role+'.html');
    writeFileSync(file,html.replace('<script>',()=>'<script>'+bootstrap+'</script><script>'));
    const output=execFileSync(chrome,['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+join(dir,role),'--window-size='+width+',850','--virtual-time-budget=2000','--dump-dom',pathToFileURL(file).href],{encoding:'utf8',timeout:30000,stdio:['ignore','pipe','pipe']});
    const result=output.match(/<body[^>]*>PASS536:([^<]*)</);
    assert.ok(result,output.slice(-380));
    const calls=JSON.parse(decodeURIComponent(result[1]));
    if(role!=='owner')return assert.equal(calls.length,0);
    const {name,args}=calls[0];
    assert.equal(name,'decide_sale_review');
    assert.deepEqual(args,{p_line:row.sale_item_id,p_revision:1,p_action:'link_movements',p_reason:'fixture evidence',p_verified:true});
    assert.equal(d.run(`select decide_sale_review('${args.p_line}',${args.p_revision},'${args.p_action}','${args.p_reason}',${args.p_verified})`),'2');
    assert.equal(d.admin('select count(*) from sale_review_links'),'2');
    assert.equal(d.admin('select count(*) from sale_review_events'),'1');
    assert.equal(snapshot(),before);
   });
  }
 }finally{pg.stop();rmSync(dir,{recursive:true,force:true})}
});
