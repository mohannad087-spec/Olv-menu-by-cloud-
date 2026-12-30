// منطق مشترك بين شاشة "بيع سريع" وشاشة "المبيعات" (كلاهما يبيع أصناف
// من المنيو، وكلاهما ينزّل الخامات من المخزون عبر نفس دالة record_sale)
const OlvCart = (function () {
  let items = []; // {productId, name, unitBase, addons:[{id,name,price}], qty, note}
  // رقم مرجعي للبيع الحالي (record_sale p_client_ref): نفس الرقم لكل محاولات دفع نفس السلة،
  // فإذا الطلب وصل للسيرفر والرد ضاع (انقطاع نت) وانعاد إرساله، ما بيتسجّل البيع مرتين.
  // بيتجدد مع أي تغيير بالسلة.
  let saleRef = null;
  let lastRequest = null;
  let sending = false;
  function referenceFor(operation, args) {
    const signature = JSON.stringify([operation,args]);
    if (!saleRef || lastRequest !== signature) saleRef = newRef();
    lastRequest = signature;
    return saleRef;
  }
  function singleFlight(send) {
    return async options => {
      if (sending) throw new Error("الإرسال قيد التنفيذ، انتظر الرد");
      sending = true;
      try { return await send(options); }
      finally { sending = false; }
    };
  }
  function finish(sent) {
    items = items.filter(item => {
      if (!sent.has(item)) return true;
      const extra = item.qty - sent.get(item);
      if (extra <= 0) return false;
      item.qty = extra;
      return true;
    });
    touch();
  }
  const touch = () => { saleRef = null; lastRequest = null; };
  // نوع الطلب الحالي: صنف إله hall_price بينباع بهالسعر لطلبات «صالة» فقط (السفري/التوصيل بالسعر العادي).
  // السيرفر (record_sale) بيطبّق نفس القاعدة، فهاد بس عشان السلة تعرض المجموع الصح.
  let mode = null;
  const HALL = "صالة";
  const unit = (item) => (mode === HALL && Number(item.hallPrice) > 0 ? Number(item.hallPrice) : item.unitBase);
  function setMode(t) { mode = t || null; }
  const newRef = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  function add(product, addons, qty, note) {
    touch();
    items.push({
      productId: product.id,
      name: product.name,
      noKitchen: !!product.no_kitchen_print, // ما بينطبع بأي طابعة قسم (بس بالفاتورة)
      noTakeaway: !!product.no_print_takeaway, // ما بينطبع على طابعة القسم بالسفري بس (نسكافيه/كابتشينو)
      category: product.category || null, // لشاشة المطبخ المحلية وقت انقطاع النت (أي محطة بتحضّره)
      unitBase: Number(product.price),
      hallPrice: Number(product.hall_price) > 0 ? Number(product.hall_price) : null,
      addons: addons.map((a) => ({ id: a.id, name: a.name, price: Number(a.price) })),
      qty,
      note: note || "",
    });
  }

  function removeAt(idx) {
    touch();
    items.splice(idx, 1);
  }

  // يعدّل بيانات سطر موجود بالسلة (الكمية/الإضافات/الملاحظة) — تُستخدم
  // لما يفتح المستخدم سطرًا بالتذكرة عشان يخصّصه بعد الإضافة السريعة
  function updateAt(idx, patch) {
    touch();
    const item = items[idx];
    if (!item) return;
    Object.assign(item, patch);
  }

  // يزيد/ينقص كمية سطر موجود مباشرة (بدون فتح شاشة التخصيص) — الحد الأدنى 1
  function incrementQtyAt(idx, delta) {
    touch();
    const item = items[idx];
    if (!item) return;
    item.qty = Math.max(1, item.qty + delta);
  }

  function clear() {
    touch();
    items = [];
  }

  function all() {
    return items;
  }

  function restore(savedItems) {
    touch();
    items = Array.isArray(savedItems) ? savedItems : [];
  }

  function lineTotal(item) {
    const addonsTotal = item.addons.reduce((s, a) => s + a.price, 0);
    return (unit(item) + addonsTotal) * item.qty;
  }

  function total() {
    return items.reduce((s, item) => s + lineTotal(item), 0);
  }

  async function checkout({ paymentMethod, entryDate, extraNotes, orderType, cashReceived, changeDue, tableNumber, customerPhone, customerName, discountAmount, deliveryFee, staffCharge }) {
    if (!items.length) throw new Error("السلة فاضية");
    setMode(orderType);
    const subtotal = total();
    // الخصم يُطبّق هون قبل التوزيع على كاش/شبكة/توصيل — لا يوجد عمود خصم مخصص
    // بجدول المبيعات حاليًا، فبنسجّله كملاحظة بس المبلغ الفعلي المحصّل هو الصافي بعد الخصم
    const discount = Math.min(Math.max(Number(discountAmount) || 0, 0), subtotal);
    // بدل التوصيل: بيتضاف على المبلغ المحصّل (السيرفر بيقبل المدفوع الأعلى من الأصناف)، وبيتسجّل بالملاحظات
    const fee = Math.min(Math.max(Number(deliveryFee) || 0, 0), 50);
    const grand = subtotal - discount + fee;
    const notesParts = items.map((item) => {
      const addonsTxt = item.addons.length ? ` (${item.addons.map((a) => a.name).join("، ")})` : "";
      const noteTxt = item.note ? ` [${item.note}]` : "";
      return `${item.qty}x ${item.name}${addonsTxt}${noteTxt}`;
    });
    if (discount > 0) notesParts.push(`خصم ${olvFormatMoney(discount)}`);
    if (fee > 0) notesParts.push(`بدل توصيل ${olvFormatMoney(fee)}`);
    if (extraNotes) notesParts.push(extraNotes);
    const notes = notesParts.join("، ");

    const rpcItems = items.map((item) => ({
      product_id: item.productId,
      qty: item.qty,
      addon_ids: item.addons.map((a) => a.id),
      note: item.note || null,
    }));

    const args = {
      p_entry_date: entryDate,
      p_cash: paymentMethod === "cash" ? grand : 0,
      p_card: paymentMethod === "card" || paymentMethod === "cliq" ? grand : 0, // كليك بيتحسب مع الشبكة (مش كاش)، وبيتعلّم بالملاحظات
      p_delivery: paymentMethod === "delivery" ? grand : 0,
      p_notes: notes,
      p_items: rpcItems,
      p_order_type: orderType || null,
      p_cash_received: cashReceived ?? null,
      p_change_due: changeDue ?? null,
      p_table_number: tableNumber ?? null,
      p_customer_phone: customerPhone ?? null,
      p_customer_name: customerName ?? null,
    };
    const queuedBefore = window.olvGetOfflineQueueCount ? window.olvGetOfflineQueueCount() : 0;
    const staff = paymentMethod === "staff";
    const operation = staff ? "record_staff_sale_checked" : "record_sale";
    if (staff) {
      if (!staffCharge?.id || !(staffCharge.amount > 0)) throw new Error("اختار الموظف");
      if (discount > 0) throw new Error("ألغِ الخصم الإضافي أولاً، خصم الموظف محسوب تلقائياً");
      for (const key of ["p_cash","p_card","p_delivery","p_cash_received","p_change_due"]) delete args[key];
      Object.assign(args, {p_profile_id:staffCharge.id,p_amount:staffCharge.amount,p_note:staffCharge.note,p_fee:fee});
    }
    const ref = referenceFor(operation, args);
    const sent = new Map(items.map(item => [item, item.qty]));
    const sentItems = items.map(item => ({...item, frozenUnit:unit(item), addons:item.addons.map(a=>({...a}))}));
    const {data,error} = await window.supabaseClient.rpc(operation, { ...args, p_client_ref: ref });
    // لا نعيد إرسال بيع بدون مرجع حتى لو رفض الخادم التوقيع الجديد.
    if (staff && error?.code === "PGRST202") throw new Error("يلزم تفعيل حفظ البيع والذمة معاً قبل استخدام حساب الموظف");
    if (error) throw error;
    if (staff && !data) throw new Error("ما وصل تأكيد البيع والذمة، أعد المحاولة بنفس السلة والموظف");
    // النت مقطوع والبيع انحفظ بطابور الكاشير: منبعت نسخة لكمبيوتر المحل حتى توصل للمطبخ والبارات هلق
    const queued = !staff && !!(window.olvGetOfflineQueueCount && window.olvGetOfflineQueueCount() > queuedBefore);
    lastOffline = { queued, sentToKitchen: false, orderNo: null };
    if (queued && window.OlvLocal && window.OlvLocal.enabled) {
      try {
        const r = await window.OlvLocal.post("orders", {
          client_ref: ref,
          created_at: new Date().toISOString(),
          order_type: orderType || null,
          table_number: tableNumber ?? null,
          customer_name: customerName ?? null,
          // بيانات الطباعة: جسر الطباعة على كمبيوتر المحل بيطبع الفاتورة وتذاكر الأقسام من غير نت
          print: {
            customer_phone: customerPhone ?? null,
            cash_amount: args.p_cash, card_amount: args.p_card, delivery_amount: args.p_delivery,
            discount_amount: discount, delivery_fee: fee, cash_received: cashReceived ?? null, change_due: changeDue ?? null,
            items: sentItems.map((item) => ({
              product_name: item.name,
              qty: item.qty,
              unit_price: item.frozenUnit,
              addons_total: item.addons.reduce((s, a) => s + a.price, 0),
              addons_summary: item.addons.length ? item.addons.map((a) => a.name).join("، ") : null,
              note: item.note || null,
              category: item.category || (window.olvCategoryOf ? window.olvCategoryOf(item.productId) : null),
              no_kitchen: !!item.noKitchen || (!!item.noTakeaway && orderType === "سفري"),
            })),
          },
          items: sentItems.map((item) => ({
            product_name: item.name,
            qty: item.qty,
            addons_summary: item.addons.length ? item.addons.map((a) => a.name).join("، ") : null,
            note: item.note || null,
            category: item.category || (window.olvCategoryOf ? window.olvCategoryOf(item.productId) : null),
          })),
        });
        lastOffline = { queued, sentToKitchen: true, orderNo: r.order_no || null };
      } catch (e) {
        console.error("olv-local: الطلب ما وصل لكمبيوتر المحل", e);
      }
    }
    finish(sent);
    return data;
  }

  // آخر بيع: انحفظ بدون نت؟ ووصل للمطبخ عن طريق كمبيوتر المحل؟ (بتقرأها شاشة الكاشير)
  let lastOffline = { queued: false, sentToKitchen: false, orderNo: null };

  // إرسال الأصناف لحساب الطاولة المفتوح بدون دفع (place_table_order): أول إرسال بيفتح الحساب وبعده بتنضاف عليه،
  // وبينطبع للأقسام الأصناف المرسلة بس. الفاتورة بتنطبع لما الكاشير يحاسب من صفحة الطاولات.
  async function sendToTab({ tableNumber, entryDate, customerPhone, customerName }) {
    if (!items.length) throw new Error("السلة فاضية");
    if (!tableNumber) throw new Error("اكتب رقم الطاولة");
    setMode("صالة");
    const grand = total();
    const rpcItems = items.map((item) => ({
      product_id: item.productId,
      qty: item.qty,
      addon_ids: item.addons.map((a) => a.id),
      note: item.note || null,
    }));
    const sent = new Map(items.map(item => [item, item.qty]));
    const sentItems = items.map(item => ({...item, frozenUnit:unit(item), addons:item.addons.map(a=>({...a}))}));
    const queuedBefore = window.olvGetOfflineQueueCount ? window.olvGetOfflineQueueCount() : 0;
    const args = {
      p_entry_date: entryDate,
      p_total: grand,
      p_notes: null,
      p_items: rpcItems,
      p_table_number: tableNumber,
      p_customer_phone: customerPhone ?? null,
      p_customer_name: customerName ?? null,
    };
    const ref = referenceFor("place_table_order", args);
    const {data,error} = await window.supabaseClient.rpc("place_table_order", {...args,p_client_ref:ref});
    if (error) throw error;
    // النت مقطوع: الطلب انحفظ بطابور الكاشير وبيوصل للحساب لما يرجع النت. منبعته لكمبيوتر المحل حتى يوصل
    // لشاشات المطبخ والبار وينطبع هلق (تذاكر الأقسام بس، الفاتورة بتنطبع عند «حاسب الطاولة»)
    const queued = !!(window.olvGetOfflineQueueCount && window.olvGetOfflineQueueCount() > queuedBefore);
    lastOffline = { queued, sentToKitchen: false, orderNo: null };
    if (queued && window.OlvLocal && window.OlvLocal.enabled) {
      try {
        const r = await window.OlvLocal.post("orders", {
          client_ref: ref,
          created_at: new Date().toISOString(),
          order_type: "صالة",
          table_number: tableNumber,
          customer_name: customerName ?? null,
          print: {
            kitchen_only: true,
            customer_phone: customerPhone ?? null,
            items: sentItems.map((item) => ({
              product_name: item.name,
              qty: item.qty,
              unit_price: item.frozenUnit,
              addons_total: item.addons.reduce((s, a) => s + a.price, 0),
              addons_summary: item.addons.length ? item.addons.map((a) => a.name).join("، ") : null,
              note: item.note || null,
              category: item.category || (window.olvCategoryOf ? window.olvCategoryOf(item.productId) : null),
              no_kitchen: !!item.noKitchen,
            })),
          },
          items: sentItems.map((item) => ({
            product_name: item.name,
            qty: item.qty,
            addons_summary: item.addons.length ? item.addons.map((a) => a.name).join("، ") : null,
            note: item.note || null,
            category: item.category || (window.olvCategoryOf ? window.olvCategoryOf(item.productId) : null),
          })),
        });
        lastOffline = { queued, sentToKitchen: true, orderNo: r.order_no || null };
      } catch (e) {
        console.error("olv-local: الطلب ما وصل لكمبيوتر المحل", e);
      }
    }
    finish(sent);
    return data;
  }
  return { atomicStaffSale:true, sendToTab:singleFlight(sendToTab), setMode, unitPrice: unit, add, removeAt, updateAt, incrementQtyAt, clear, all, restore, lineTotal, total, checkout:singleFlight(checkout), lastOffline: () => lastOffline };
})();
