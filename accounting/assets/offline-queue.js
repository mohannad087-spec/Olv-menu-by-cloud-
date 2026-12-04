// "الحفظ المحلي وقت انقطاع الإنترنت": يعترض كل طلبات الكتابة (إضافة/
// تعديل/حذف/rpc) الموجّهة لقاعدة بيانات Supabase عبر fetch مخصَّص يُمرَّر
// لعميل Supabase (راجع supabase-client.js)، قبل ما توصل الشبكة فعليًا.
// لو فشل الطلب بسبب انقطاع حقيقي بالإنترنت (وليس رفض من السيرفر نفسه)،
// بدل ما تضيع العملية، تُخزَّن كاملة (الرابط، الترويسات، والمحتوى) بصندوق
// محلي بالمتصفح (localStorage)، ونرجّع للكود المستدعي استجابة ناجحة
// صوريّة فارغة — بالضبط متل نجاح حقيقي، لأن كل نداءات الكتابة بالبرنامج
// (راجع كل صفحات accounting/*.html) تتعامل فقط مع { error }، ولا تعتمد
// أبدًا على الصف المُرجَع من نداء الكتابة نفسه. أول ما يرجع الاتصال،
// تُعاد كل الطلبات المخزَّنة بنفس ترتيبها الأصلي تلقائيًا (flushQueue).
//
// لا نُخزّن أبدًا عمليات القراءة (select) — لا معنى لـ"إعادة تشغيلها"
// لاحقًا، وفشلها الطبيعي وقت الانقطاع معالج أصلًا برسالة الخطأ الموجودة
// (auth-guard.js: olvIsNetworkError).
(function () {
  const QUEUE_KEY = "olv_offline_queue_v1";
  const FAILED_KEY = "olv_offline_failed_v1";
  const WRITE_METHODS = new Set(["POST", "PATCH", "DELETE", "PUT"]);
  let flushing = false;

  function loadQueue() {
    try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]"); } catch (e) { return []; }
  }

  function saveQueue(list) {
    try { localStorage.setItem(QUEUE_KEY, JSON.stringify(list)); } catch (e) { /* تجاهل (خزنة ممتلئة مثلاً) */ }
    window.dispatchEvent(new CustomEvent("olv-offline-queue-change", { detail: { count: list.length } }));
  }

  function loadFailed() {
    try { return JSON.parse(localStorage.getItem(FAILED_KEY) || "[]"); } catch (e) { return []; }
  }

  function saveFailed(list) {
    try { localStorage.setItem(FAILED_KEY, JSON.stringify(list)); } catch (e) { /* تجاهل */ }
    window.dispatchEvent(new CustomEvent("olv-offline-queue-change", { detail: { count: loadQueue().length } }));
  }

  function isNetworkFailure(err) {
    const msg = (err && err.message) ? err.message.toLowerCase() : "";
    return msg.includes("failed to fetch") || msg.includes("networkerror") || msg.includes("load failed");
  }

  function normalizeHeaders(headers) {
    if (!headers) return {};
    if (headers instanceof Headers) return Object.fromEntries(headers.entries());
    return Object.assign({}, headers);
  }

  // صاحب العملية: معرّف المستخدم (sub) من توكن Authorization وقت الحفظ. بدونه، لو انتهت الجلسة
  // وبدّل موظف تاني الدخول على نفس الجهاز، كانت عمليات الموظف الأول تنرسل بتوكن الموظف الثاني
  // (فتنكتب بسجل التدقيق باسمه). التوكن المنتهي بيضل بنفع لقراءة الـsub منه.
  function jwtSub(headers) {
    try {
      const h = headers && (headers.Authorization || headers.authorization);
      const tok = h && String(h).replace(/^Bearer\s+/i, "");
      const part = tok && tok.split(".")[1];
      if (!part) return null;
      const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
      const json = decodeURIComponent(atob(b64).split("").map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2)).join(""));
      return JSON.parse(json).sub || null;
    } catch (e) { return null; }
  }

  function enqueue(url, method, headers, body) {
    const list = loadQueue();
    const hdrs = normalizeHeaders(headers);
    list.push({
      id: "q-" + Date.now() + "-" + Math.random().toString(36).slice(2),
      url: String(url), method, headers: hdrs, body: body || null,
      user_id: jwtSub(hdrs),
      queued_at: new Date().toISOString(),
    });
    saveQueue(list);
  }

  // استجابة صوريّة ناجحة فارغة — تكافئ Prefer: return=minimal (السلوك
  // الافتراضي لكل نداءات الكتابة بالبرنامج، راجع التعليق فوق)
  function fakeQueuedResponse() {
    return new Response("", { status: 201, headers: { "content-type": "application/json" } });
  }

  // الـfetch المخصَّص المُمرَّر لعميل Supabase (global.fetch) — شفّاف
  // بالكامل لأي طلب غير كتابة (قراءة، مصادقة...)، ويتدخّل فقط لما تفشل
  // كتابة فعلية على /rest/v1/ بسبب انقطاع شبكة حقيقي
  // انقطاع معروف: آخر فشل شبكة صار من شوي. مكتبة Supabase بتعيد كل قراءة فاشلة 3 مرات
  // بفواصل (حوالي 7 ثواني للقراءة الوحدة)، فوقت الانقطاع المعروف منرجّع الفشل فورًا باسم
  // AbortError (المكتبة ما بتعيد المحاولة عليه) حتى الصفحات ما تعلّق
  let lastNetFail = window.OLV_LOCAL_OFFLINE ? Date.now() : 0;
  const knownOffline = () => Date.now() - lastNetFail < 20000;
  function fastFail(err) {
    const e = new Error((err && err.message) || "Failed to fetch");
    e.name = "AbortError";
    return e;
  }

  // مهلة الطلبات: بدونها، لما الراوتر شغال والنت مقطوع، المتصفح بيستنى نص دقيقة أو أكتر قبل ما يفشل،
  // والكاشير بيشوف الدفع «معلّق». البيع نفسه مهلته قصيرة لأن تكراره آمن (client_ref بيمنع البيع المزدوج)
  const SALE_TIMEOUT_MS = 6000;
  const WRITE_TIMEOUT_MS = 10000;
  const READ_TIMEOUT_MS = 8000;
  const isRestUrl = (u) => /\/(rest|auth)\/v1\//.test(u) || /\/functions\/v1\//.test(u);

  // بيع فيه client_ref: السيرفر بيتجاهل التكرار، فآمن نخزّنه ونعيد إرساله حتى لو الطلب الأول وصل فعلًا
  function isIdempotentSale(urlStr, body) {
    return /\/rpc\/(record_sale|place_table_order|waiter_place_order)/.test(urlStr) && typeof body === "string" && body.indexOf("p_client_ref") !== -1;
  }

  async function offlineAwareFetch(url, opts) {
    opts = opts || {};
    const method = (opts.method || "GET").toUpperCase();
    const urlStr = String(url && url.url ? url.url : url);
    // إعادة الطباعة ما بتنحفظ أوفلاين: لازم تفشل بوضوح، مش تنطبع فجأة بعد ساعات
    // كمان طباعة فاتورة الطاولة (staff_print_bill / waiter_print_bill) وردّ تنبيه الكاشير: لحظية، ما بتنفع بعد ساعات
    // وكمان دوال القراءة (بتنادى بـPOST بس بترجّع بيانات: لو انحفظت بالطابور بترجع «نجاح فاضي» بدل الخطأ) والعمليات اللحظية
    // (اختبار طباعة، موافقة مدير، منطقة الخطر): ما بتنفع بعد ساعات
    const isSupabaseWrite = WRITE_METHODS.has(method) && /\/rest\/v1\//.test(urlStr)
      && !/\/rpc\/(reprint_receipt|reprint_receipt_to|staff_print_bill|waiter_print_bill|waiter_reply_nudge|dismiss_table_nudge|nudge_table|waiter_tables|waiter_menu|waiter_printers|waiter_nudges|table_nudges_active|attendance_summary|attendance_report|attendance_daily|staff_meals_report|staff_meal_candidates|staff_names|has_manager_pin|request_approval|staff_account_approval|danger_zone_action|staff_test_print|test_print|test_drawer)(\?|$|\/)/.test(urlStr);
    // النت مقطوع ومعروف (الفحص الدوري أو فشل قريب): ما منحاول نوصل أصلًا — البيع بينحفظ محليًا فورًا
    if (knownOffline() && isRestUrl(urlStr)) {
      if (isSupabaseWrite) {
        enqueue(urlStr, method, opts.headers, opts.body);
        return fakeQueuedResponse();
      }
      throw fastFail();
    }
    const sale = isIdempotentSale(urlStr, opts.body);
    const ms = !isRestUrl(urlStr) ? 0 : sale ? SALE_TIMEOUT_MS : isSupabaseWrite ? WRITE_TIMEOUT_MS : READ_TIMEOUT_MS;
    const ctl = ms && typeof AbortController !== "undefined" ? new AbortController() : null;
    let timedOut = false;
    let timer = null;
    let callOpts = opts;
    if (ctl) {
      timer = setTimeout(() => { timedOut = true; ctl.abort(); }, ms);
      if (opts.signal) {
        if (opts.signal.aborted) ctl.abort();
        else opts.signal.addEventListener("abort", () => ctl.abort(), { once: true });
      }
      callOpts = Object.assign({}, opts, { signal: ctl.signal });
    }
    try {
      const res = await fetch(url, callOpts);
      lastNetFail = 0;
      return res;
    } catch (err) {
      if (!timedOut && !isNetworkFailure(err)) throw err;
      lastNetFail = Date.now();
      if (isSupabaseWrite && (!timedOut || sale)) {
        enqueue(urlStr, method, opts.headers, opts.body);
        return fakeQueuedResponse();
      }
      // انتهت المهلة لعملية مش آمنة نكررها (ممكن وصلت فعلًا): منفشلها بوضوح بدل ما نخزّنها ونكررها
      if (timedOut) throw fastFail(new Error("Failed to fetch (timeout)"));
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // يحاول تحديث توكن الجلسة (لو انتهت صلاحيته أثناء فترة انقطاع طويلة)
  // ويعيد كتابة ترويسة Authorization على كل الطلبات المخزَّنة بنفس
  // التوكن الجديد قبل إعادة إرسالها — بدون هذا، أي انقطاع أطول من صلاحية
  // الجلسة (ساعة افتراضيًا) بيخلي كل العمليات المحفوظة ترفض بـ401 للأبد
  // يرجّع { token, userId } للجلسة الحالية بعد التجديد
  async function refreshAuthHeader() {
    if (!window.supabaseClient) return null;
    const { data, error } = await window.supabaseClient.auth.refreshSession();
    if (error || !data || !data.session) return null;
    return { token: data.session.access_token, userId: data.session.user && data.session.user.id };
  }

  const ownerOf = (item) => item.user_id || jwtSub(item.headers);

  // نبدّل التوكن فقط على عمليات المستخدم الحالي نفسه. عمليات موظف تاني بتضل محفوظة بتوكنها
  // لحد ما هو يسجّل دخول ويزامنها، ما بنرسلها أبدًا باسم غير صاحبها
  function rewriteQueuedAuth(list, newToken, userId) {
    list.forEach((item) => {
      if (!userId || ownerOf(item) !== userId) return;
      if (item.headers && item.headers.Authorization) {
        item.headers.Authorization = "Bearer " + newToken;
      }
      if (item.headers && item.headers.authorization) {
        item.headers.authorization = "Bearer " + newToken;
      }
    });
  }

  // هل هاي عملية settle_table_tab رفضها السيرفر لأنه الحساب منسدّد أصلًا؟ (تكرار لعملية نجحت قبل)
  // شرط النجاح: ولا واحد من الحسابات لسا مفتوح، وواحد على الأقل منسدّد ومكتمل
  async function alreadySettledTab(item, reason) {
    try {
      if (!/\/rpc\/settle_table_tab/.test(item.url || "") || !/انسدّد|انلغى/.test(String(reason || ""))) return false;
      const body = JSON.parse(item.body || "{}");
      const ids = (body.p_sale_ids || []).filter((x) => /^[0-9a-f-]{36}$/i.test(String(x)));
      if (!ids.length) return false;
      const base = String(item.url).replace(/\/rpc\/settle_table_tab.*$/, "");
      const r = await fetch(`${base}/sales_entries?select=id,tab_open,status&id=in.(${ids.join(",")})`, { headers: item.headers });
      if (!r.ok) return false;
      const rows = await r.json();
      if (!Array.isArray(rows) || !rows.length) return false;
      return rows.every((x) => !x.tab_open) && rows.some((x) => x.status === "completed");
    } catch (e) { return false; }
  }

  // يعيد إرسال كل الطلبات المخزَّنة بترتيبها الأصلي بالضبط (fetch مباشر،
  // بدون المرور بـofflineAwareFetch، حتى ما نعيد تخزينها من جديد لو
  // فشلت لنفس السبب). نتوقف عند أول عملية ما نجحت (شبكة لسا مقطوعة، أو
  // 401 وتعذّر تجديد الجلسة، أو أي رفض تاني من السيرفر) — أبدًا ما نحذف
  // عملية محفوظة بصمت، حتى لو فشلت أكتر من مرة، تفاديًا لضياع بيانات
  // مالية حقيقية (بيع، مصروف...) بدون علم صاحب المطعم
  async function flushQueue() {
    if (flushing) return;
    flushing = true;
    try {
      let list = loadQueue();
      const skipped = new Set(); // عمليات موظف تاني انتهت صلاحية توكنها: بتضل بالطابور وما بتوقف غيرها
      while (true) {
        const item = list.find((x) => !skipped.has(x.id));
        if (!item) break;
        let res;
        try {
          res = await fetch(item.url, { method: item.method, headers: item.headers, body: item.body });
        } catch (err) {
          break; // لسا ما في نت فعليًا — نتوقف ونعيد المحاولة لاحقًا
        }
        if (res.status === 401) {
          const cur = await refreshAuthHeader();
          if (!cur) break; // لازم تسجيل دخول من جديد لمزامنة المحفوظ
          if (ownerOf(item) !== cur.userId) {
            // العملية تخص موظف تاني: ما منرسلها بتوكن الموظف الحالي. بتنتظر صاحبها
            skipped.add(item.id);
            continue;
          }
          rewriteQueuedAuth(list, cur.token, cur.userId);
          saveQueue(list);
          continue; // نعيد نفس العنصر بالتوكن الجديد
        }
        if (!res.ok) {
          // مشكلة مؤقتة بالسيرفر: منستنى ومنعيد المحاولة لاحقًا
          if (res.status >= 500 || res.status === 408 || res.status === 429) {
            console.error("olv-offline-queue: تعذّرت مزامنة عملية محفوظة محليًا (سيُعاد المحاولة لاحقًا)", item, res.status);
            break;
          }
          // السيرفر رفض العملية نفسها (مثلًا خصم أكبر من المسموح، صنف انحذف): ما منحذفها بصمت ولا
          // منخليها توقف كل اللي بعدها — بتنتقل لقائمة «مرفوضة» بتظهر للمستخدم يقرر فيها
          const text = await res.text().catch(() => "");
          let reason = text;
          try { const j = JSON.parse(text); reason = j.message || j.hint || text; } catch (e) { /* نص عادي */ }
          // «حاسب الطاولة» انسدّدت قبل (الطلب الأول وصل للسيرفر فعليًا ثم انقطع الرد): هاي إعادة مكررة، مش ضياع.
          // منتأكد من السيرفر إنه الحساب فعلًا منسدّد، وبهالحالة منعتبر العملية ناجحة وبتنشال من القائمة لحالها
          if (await alreadySettledTab(item, reason)) {
            list.splice(list.indexOf(item), 1);
            saveQueue(list);
            continue;
          }
          const failed = loadFailed();
          failed.push(Object.assign({}, item, { failed_at: new Date().toISOString(), status: res.status, reason: String(reason).slice(0, 300) }));
          saveFailed(failed);
          list.splice(list.indexOf(item), 1);
          saveQueue(list);
          continue;
        }
        list.splice(list.indexOf(item), 1);
        saveQueue(list);
      }
    } finally {
      flushing = false;
    }
  }

  window.olvOfflineFetch = offlineAwareFetch;
  window.olvMarkOffline = () => { lastNetFail = Date.now(); };
  window.olvMarkOnline = () => { lastNetFail = 0; };
  window.olvFlushOfflineQueue = flushQueue;
  window.olvGetOfflineQueueCount = function () { return loadQueue().length; };
  // العمليات اللي رفضها السيرفر بعد رجوع النت (بتعرضها connection-status.js)
  window.olvGetOfflineFailed = loadFailed;
  // إعادة محاولة: بترجع لآخر الصف وبتنرفع من جديد (بتنفع لو السبب انحل، مثلًا مدير وافق على الخصم)
  window.olvRetryOfflineFailed = function (id) {
    const failed = loadFailed();
    const i = failed.findIndex((x) => x.id === id);
    if (i < 0) return;
    const item = failed.splice(i, 1)[0];
    ["failed_at", "status", "reason"].forEach((k) => delete item[k]);
    saveFailed(failed);
    const list = loadQueue();
    list.push(item);
    saveQueue(list);
    flushQueue();
  };
  window.olvDiscardOfflineFailed = function (id) {
    saveFailed(loadFailed().filter((x) => x.id !== id));
  };

  window.addEventListener("online", flushQueue);
  window.dispatchEvent(new CustomEvent("olv-offline-queue-change", { detail: { count: loadQueue().length } }));
})();
