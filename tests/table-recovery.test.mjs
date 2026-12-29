import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../accounting/tables.html',import.meta.url),'utf8');
const src=html.slice(html.indexOf('const CACHE_KEY = "olv_tables_cache'),html.indexOf('let kickT ='));
function device(){
  const nodes={},events={};
  const el=id=>nodes[id]??={style:{},classList:{toggle(_,on){nodes[id].on=on}}};
  const s={regTables:[],occ:new Map(),sales:[],reservations:[],resReady:true,
    WINDOW_H:24,live:true,lastPollAt:0,render(){},loadNudges(){},key:String,clock:String,
    errBox:el('err'),olvShowError:e=>e.style.display='block',document:{getElementById:el},
    console:{warn(){}},localStorage:{setItem:(_,v)=>s.cache=v,getItem:()=>s.cache},
    addEventListener:(name,fn)=>events[name]=fn,olvPendingTabPayments:()=>s.pending,
    OlvLocal:{enabled:true,get:async()=>({sales:s.extra||[]})}};
  s.window=s;
  s.db={from(table){
    let fields='';
    const chain=new Proxy({}, {get(_,k){
      if(k!=='then')return arg=>{if(k==='select')fields=arg;return chain};
      return resolve=>{
        if(s.down)return resolve({error:new Error('timeout')});
        if(table==='table_reservations'&&s.noRes)return resolve({error:new Error('missing')});
        let data=[];
        if(table==='restaurant_tables'&&!s.empty)data=[{table_number:s.number||1}];
        if(table==='sales_entries')data=[{id:'cloud',...(fields.includes('client_ref')?{client_ref:'abc'}:{})}];
        resolve({data});
      };
    }});
    return chain;
  }};
  vm.runInNewContext(src+';window.off=()=>offlineMode',s);
  return Object.assign(s,{el,events});
}
test('stale snapshot overrides subscribed indicator until a complete refresh',async()=>{
  const d=device();await d.load();const cache=d.cache;
  d.empty=true;await d.load();
  assert.equal(d.cache,cache);assert.equal(d.regTables.length,1);
  assert.equal(d.el('off-banner').hidden,false);assert.equal(d.el('t-live').on,false);
  d.empty=false;d.number=2;await d.events.online();
  assert.equal(d.regTables[0].table_number,2);assert.equal(d.el('off-banner').hidden,true);
  assert.equal(d.el('t-live').on,true);
});
test('offline terminal copy cannot duplicate a synced sale or reveal a pending settlement',async()=>{
  const d=device();await d.load();d.down=true;
  d.extra=[{id:'local-abc'},{id:'local-new'}];await d.load();
  assert.equal(d.sales.map(x=>x.id).join(),'cloud,local-new');
  d.pending=[{ids:['local-abc']}];await d.load();assert.equal(d.sales.map(x=>x.id).join(),'local-new');
  d.down=false;await d.load();assert.equal(d.sales.length,0);
  d.pending=[];await d.load();assert.equal(d.sales.length,1);
});
test('unavailable reservations stay unavailable offline',async()=>{
  const d=device();d.noRes=true;await d.load();d.down=true;await d.load();
  assert.equal(d.resReady,false);
});
test('first outage and malformed snapshots permit rapid retry without claiming live data',async()=>{
  for(const cache of [undefined,'{"regTables":[{}],"occ":[1]}']){
    const d=device();d.cache=cache;d.down=true;await d.load();
    assert.equal(d.off(),true);assert.equal(d.errBox.style.display,'block');
    d.down=false;await d.events.online();assert.equal(d.off(),false);assert.equal(d.errBox.style.display,'none');
  }
});
