// تجربة «الطباعة المحلية أولًا»: بنعدّل صفحة البيع (sale-cart.js) وهي رايحة للمتصفح على كمبيوتر المحل بس،
// بدون ما نغيّر شي بالموقع الأصلي ولا عند أي جهاز تاني. لو البيع للسحابة ما رجع بخلال مهلة قصيرة،
// الصفحة بتبعت نسخة من الطلب لسيرفر المحل (نفس client_ref) فبينطبع من الشبكة المحلية بدون ما ينتظر النت،
// وجسر الطباعة بيتجاهل نسخة السحابة لما ترجع (wasPrintedLocally). ما بتحصل أي نسخة محلية إذا النت سريع.
// الإيقاف: config.json → "localFirst": false (أو احذف الملف) وإعادة تشغيل سيرفر المحل.
// إذا تغيّر شكل sale-cart.js بالموقع الأصلي وما لقينا نقطة التعديل، بنرجّع الملف متل ما هو.
const ANCHOR = /(const sentItems = items\.slice\(\);\r?\n)(\s*)(let \{ data, error \} = await window\.supabaseClient\.rpc\("record_sale", refSupported \? \{ \.\.\.args, p_client_ref: saleRef \} : args\);)/;

function patchSaleCart(buf, delayMs) {
  const src = String(buf);
  const m = ANCHOR.exec(src);
  if (!m) return { body: buf, patched: false };
  const ind = m[2];
  const block = `
${ind}// [local-first] نسخة محلية للطباعة إذا السحابة تأخرت (راجع local-server/src/localfirst.js)
${ind}const __lfT0 = performance.now();
${ind}let __lfTimer = null, __lfFired = false;
${ind}if (window.OlvLocal && window.OlvLocal.enabled) {
${ind}  __lfTimer = setTimeout(() => {
${ind}    __lfFired = true;
${ind}    window.OlvLocal.post("orders", {
${ind}      client_ref: ref,
${ind}      created_at: new Date().toISOString(),
${ind}      order_type: orderType || null,
${ind}      table_number: tableNumber ?? null,
${ind}      customer_name: customerName ?? null,
${ind}      print: {
${ind}        customer_phone: customerPhone ?? null,
${ind}        cash_amount: args.p_cash, card_amount: args.p_card, delivery_amount: args.p_delivery,
${ind}        discount_amount: discount, cash_received: cashReceived ?? null, change_due: changeDue ?? null,
${ind}        items: sentItems.map((item) => ({
${ind}          product_name: item.name, qty: item.qty, unit_price: unit(item),
${ind}          addons_total: item.addons.reduce((s, a) => s + a.price, 0),
${ind}          addons_summary: item.addons.length ? item.addons.map((a) => a.name).join("، ") : null,
${ind}          note: item.note || null,
${ind}          category: item.category || (window.olvCategoryOf ? window.olvCategoryOf(item.productId) : null),
${ind}          no_kitchen: !!item.noKitchen || (!!item.noTakeaway && orderType === "سفري"),
${ind}        })),
${ind}      },
${ind}      items: sentItems.map((item) => ({
${ind}        product_name: item.name, qty: item.qty,
${ind}        addons_summary: item.addons.length ? item.addons.map((a) => a.name).join("، ") : null,
${ind}        note: item.note || null,
${ind}        category: item.category || (window.olvCategoryOf ? window.olvCategoryOf(item.productId) : null),
${ind}      })),
${ind}    }).catch((e) => console.error("olv-local-first: ما وصل لكمبيوتر المحل", e));
${ind}  }, ${Number(delayMs) >= 0 ? Number(delayMs) : 800});
${ind}}
${ind}const __lfDone = (r) => {
${ind}  clearTimeout(__lfTimer);
${ind}  try { fetch("/_local/metric", { method: "POST", headers: { "content-type": "application/json" }, keepalive: true,
${ind}    body: JSON.stringify({ kind: "sale", ref, rpc_ms: Math.round(performance.now() - __lfT0), ok: !(r && r.error), local_fired: __lfFired }) }).catch(() => {}); } catch (_) { /* قياس فقط */ }
${ind}};
`;
  const rpcCall = m[3].replace(/;$/, "");
  const wrapped = rpcCall.replace(/await (window\.supabaseClient\.rpc\([^]*\))$/, "await $1.then((r) => { __lfDone(r); return r; }, (e) => { __lfDone(null); throw e; })") + ";";
  const out = src.replace(ANCHOR, `${m[1]}${block}${ind}${wrapped}`);
  return { body: Buffer.from(out), patched: true };
}

// نفس الفكرة لإرسال طلب طاولة/ويتر لحساب مفتوح (sendToTab → place_table_order): لو السحابة تأخرت، منبعت تذاكر الأقسام
// لسيرفر المحل (kitchen_only، نفس client_ref) فبتنطبع محليًا، وجسر الطباعة بيتجاهل نسخة السحابة لما توصل.
// الفاتورة بتنطبع عند «حاسب الطاولة» (bill_kind) وما بتتأثر. إذا السحابة ردّت بخطأ بنلغي النسخة المحلية (ما انحفظ الطلب).
const TAB_ANCHOR = /(const sentItems = items\.slice\(\);\r?\n)(\s*)(const queuedBefore = [^\n]*\n)(\s*)(const \{ data, error \} = await window\.supabaseClient\.rpc\("place_table_order", \{)/;
const TAB_DONE = /(\r?\n)(\s*)(if \(error\) throw error;)(\r?\n\s*\/\/ النت مقطوع: الطلب انحفظ)/;

function patchSendToTab(src, delayMs) {
  const a = TAB_ANCHOR.exec(src);
  if (!a || !TAB_DONE.test(src)) return { body: src, patched: false };
  const ind = a[2];
  const block = `${ind}// [local-first] نسخة محلية لتذاكر الأقسام إذا السحابة تأخرت (راجع local-server/src/localfirst.js)
${ind}let __tfTimer = null;
${ind}if (window.OlvLocal && window.OlvLocal.enabled) {
${ind}  __tfTimer = setTimeout(() => {
${ind}    window.OlvLocal.post("orders", {
${ind}      client_ref: ref,
${ind}      created_at: new Date().toISOString(),
${ind}      order_type: "صالة",
${ind}      table_number: tableNumber,
${ind}      customer_name: customerName ?? null,
${ind}      print: {
${ind}        kitchen_only: true,
${ind}        customer_phone: customerPhone ?? null,
${ind}        items: sentItems.map((item) => ({
${ind}          product_name: item.name, qty: item.qty, unit_price: unit(item),
${ind}          addons_total: item.addons.reduce((s, a) => s + a.price, 0),
${ind}          addons_summary: item.addons.length ? item.addons.map((a) => a.name).join("، ") : null,
${ind}          note: item.note || null,
${ind}          category: item.category || (window.olvCategoryOf ? window.olvCategoryOf(item.productId) : null),
${ind}          no_kitchen: !!item.noKitchen,
${ind}        })),
${ind}      },
${ind}      items: sentItems.map((item) => ({
${ind}        product_name: item.name, qty: item.qty,
${ind}        addons_summary: item.addons.length ? item.addons.map((a) => a.name).join("، ") : null,
${ind}        note: item.note || null,
${ind}        category: item.category || (window.olvCategoryOf ? window.olvCategoryOf(item.productId) : null),
${ind}      })),
${ind}    }).catch((e) => console.error("olv-local-first: ما وصل لكمبيوتر المحل", e));
${ind}  }, ${Number(delayMs) >= 0 ? Number(delayMs) : 800});
${ind}}
`;
  let out = src.replace(TAB_ANCHOR, `${a[1]}${ind}${a[3]}${block}${a[4]}${a[5]}`);
  // الرد رجع: أي خطأ = الطلب ما انحفظ فنلغي النسخة المحلية اللي لسا ما انبعتت، وإلا بنلغي المؤقت لأنو الأمور تمام
  out = out.replace(TAB_DONE, (m, nl, sp, stmt, rest) => `${nl}${sp}clearTimeout(__tfTimer);${nl}${sp}${stmt}${rest}`);
  return { body: out, patched: true };
}

module.exports = { patchSaleCart, patchSendToTab };
