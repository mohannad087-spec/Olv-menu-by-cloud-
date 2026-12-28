import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto as crypto} from 'node:crypto';
const code=readFileSync(new URL('../accounting/assets/sale-cart.js',import.meta.url),'utf8');
const item={id:'product',price:2,hall_price:3,name:'اختبار'};
const options={tableNumber:'1',entryDate:'2026-12-28',orderType:'صالة',paymentMethod:'cash'};
function setup(rpc) {
  const window={crypto,supabaseClient:{rpc}};
  const cart=vm.runInNewContext(code+';OlvCart',{window,crypto,olvFormatMoney:String});
  cart.add(item,[],1);
  return cart;
}
for (const method of ['checkout','sendToTab']) {
  test(method+' keeps one client reference after a lost response and releases it after success',async()=>{
    const refs=[];
    const c=setup(async(_,args)=>{
      refs.push(args.p_client_ref);
      if(refs.length===1)throw Error('response lost');
      return {data:'ok'};
    });
    await assert.rejects(c[method](options),/lost/);
    c.setMode('صالة');
    await c[method](options);
    assert.ok(refs[0]);
    assert.equal(refs[0],refs[1]);
    c.add(item,[],1);
    await c[method](options);
    assert.notEqual(refs[1],refs[2]);
  });
  test(method+' blocks parallel submissions and keeps a newly added row',async()=>{
    const pending=Promise.withResolvers();
    let calls=0;
    const c=setup(async()=>++calls===1?pending.promise:{data:'second'});
    const first=c[method](options);
    await assert.rejects(c[method](options),/الإرسال/);
    c.add({...item,id:'second'},[],1);
    pending.resolve({data:'ok'});
    await first;
    assert.equal(calls,1);
    assert.equal(c.all().length,1);
    assert.equal(c.all()[0].productId,'second');
  });
  test(method+' changed target or payment is a different operation',async()=>{
    const refs=[];
    const c=setup(async(_,args)=>{refs.push(args.p_client_ref);return {error:new Error('rejected')}});
    await assert.rejects(c[method](options));
    await assert.rejects(c[method]({...options,tableNumber:'2',paymentMethod:'card'}));
    assert.notEqual(refs[0],refs[1]);
  });
}
test('no unsafe legacy retry without p_client_ref',async()=>{
  const refs=[];
  const c=setup(async(_,args)=>{refs.push(args.p_client_ref);return {error:{code:'PGRST202',message:'p_client_ref'}}});
  await assert.rejects(c.checkout(options));
  assert.equal(refs.length,1);
  assert.equal(c.all().length,1);
});
test('quantity added while waiting remains in the cart',async()=>{
  const pending=Promise.withResolvers();
  const c=setup(()=>pending.promise);
  const first=c.checkout(options);
  c.incrementQtyAt(0,2);
  pending.resolve({data:'ok'});
  await first;
  assert.equal(c.all()[0].qty,2);
});
