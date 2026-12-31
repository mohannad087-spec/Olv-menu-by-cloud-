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

  // القراءة الفاشلة ليست طابورًا فارغًا. لا نستبدل بيانات لم نتمكن من قراءتها.
  let storageError = "";
  function storageFailure() {
    const message = "تعذّر استخدام التخزين المحلي. راجع الطلبات قبل إعادة الإدخال ولا تمسح بيانات المتصفح.";
    if (!storageError) {
      storageError = message;
      window.dispatchEvent(new CustomEvent("olv-offline-storage-error"));
    }
    const err = new Error(message);
    err.name = "OfflineStorageError";
    return err;
  }
  function readList(key) {
    try {
      const raw = localStorage.getItem(key);
      if (raw == null) return [];
      const list = JSON.parse(raw);
      if (!Array.isArray(list) || list.some(x => !x || typeof x.id !== "string" || !x.id || typeof x.url !== "string")) throw new Error();
      return list;
    } catch { throw storageFailure(); }
  }
  const loadQueue = () => readList(QUEUE_KEY);
  const loadFailed = () => readList(FAILED_KEY);
  function writeList(key, list) {
    try { localStorage.setItem(key, JSON.stringify(list)); }
    catch { throw storageFailure(); }
    storageError = "";
  }
  function notify(count) {
    window.dispatchEvent(new CustomEvent("olv-offline-queue-change", { detail: { count } }));
  }
  function saveQueue(list) {
    writeList(QUEUE_KEY, list);
    notify(list.length);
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

  // قفل قصير للقراءة والكتابة بس. طلب الشبكة ما بعطّل إضافة طلب جديد.
  // على شبكة المحل HTTP ممكن ما تتوفّر Web Locks، فبننفّذ التعديل مباشرة بدون انتظار.
  const locks = typeof navigator !== "undefined" && navigator.locks;
  function editQueue(edit) {
    const run = () => {
      const list = loadQueue();
      if (edit(list) !== false) saveQueue(list);
    };
    return locks ? locks.request(QUEUE_KEY + ":edit", run) : run();
  }

  function finishItem(id, failure) {
    return editQueue((list) => {
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) return false;
      if (failure) {
        const failed = loadFailed();
        if (!failed.some(x => x.id === id)) {
          failed.push(Object.assign({}, list[i], failure));
          writeList(FAILED_KEY, failed);
        }
      }
      list.splice(i, 1);
    });
  }

  function enqueue(url, method, headers, body) {
    const hdrs = normalizeHeaders(headers);
    return editQueue((list) => list.push({
      id: "q-" + Date.now() + "-" + Math.random().toString(36).slice(2),
      url: String(url), method, headers: hdrs, body: body || null,
      user_id: jwtSub(hdrs),
      queued_at: new Date().toISOString(),
    }));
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
    if (typeof body !== "string") return false;
    if (urlStr.includes("/rpc/settle_table_tab_checked")) return body.includes("p_payment_ref");
    return /\/rpc\/(record_sale|place_table_order|waiter_place_order)/.test(urlStr) && body.includes("p_client_ref");
  }

  async function offlineAwareFetch(url, opts) {
    opts = opts || {};
    const method = (opts.method || "GET").toUpperCase();
    const urlStr = String(url && url.url ? url.url : url);
    // الرواتب والسلف تتطلب تأكيدًا مباشرًا ولا تدخل طابور العمليات المؤجلة.
    const payrollWrite = /\/rest\/v1\/(?:payroll_payments|payroll_adjustments|salary_advances|late_waivers|rpc\/(?:hr_create_record|hr_cancel_record|hr_set_evidence|hr_update_record|post_payroll_checked|record_payroll_payment|split_advance_installment|set_payroll_payment_date|add_salary_advance|set_salary_advance_source|set_advance_installment|delete_salary_advance|convert_advance_to_payment|auto_close_missing_punches))(?:[?\/]|$)/.test(urlStr);
    // إعادة الطباعة ما بتنحفظ أوفلاين: لازم تفشل بوضوح، مش تنطبع فجأة بعد ساعات
    // كمان طباعة فاتورة الطاولة (staff_print_bill / waiter_print_bill) وردّ تنبيه الكاشير: لحظية، ما بتنفع بعد ساعات
    // وكمان دوال القراءة (بتنادى بـPOST بس بترجّع بيانات: لو انحفظت بالطابور بترجع «نجاح فاضي» بدل الخطأ) والعمليات اللحظية
    // (اختبار طباعة، موافقة مدير، منطقة الخطر): ما بتنفع بعد ساعات
    // وتقسيم الحساب: الشاشة بدها معرّف الحساب الجديد فورًا، فما بينفع «نجاح فاضي»
    // وفواتير المشتريات: ما إلها client_ref، فإعادة إرسالها بعد انقطاع الرد ممكن تسجّلها مرتين، و«نجاح فاضي» بيمسح المسودة قبل ما تنحفظ
    const staffWrite = /\/rpc\/(record_staff_sale_checked|add_staff_charge|save_product_packaging_checked|pay_supplier_checked|save_item_card_checked|vendor_return_options|record_linked_return|cancel_linked_return|record_purchase_return|void_purchase_return|save_order_checked|change_order_checked|order_remaining|receive_order_checked|save_purchase_order|set_purchase_order_status)(\?|$|\/)/.test(urlStr);
    const cashWrite = /\/rest\/v1\/(cash_closings|cash_openings|rpc\/(cash_shift_preview|close_cash_shift|correct_cash_close))([/?]|$)/.test(urlStr);
    const isSupabaseWrite = !cashWrite && !staffWrite && WRITE_METHODS.has(method) && /\/rest\/v1\//.test(urlStr)
      && !/\/rpc\/(record_purchase_invoice|set_purchase_order_status|edit_purchase_invoice|void_purchase_invoice|split_table_tab|split_table_tabs|reprint_receipt|reprint_receipt_to|staff_print_bill|waiter_print_bill|waiter_reply_nudge|dismiss_table_nudge|nudge_table|waiter_tables|waiter_menu|waiter_printers|waiter_nudges|table_nudges_active|attendance_summary|attendance_report|attendance_daily|staff_meals_report|staff_meal_candidates|staff_names|has_manager_pin|request_approval|staff_account_approval|danger_zone_action|staff_test_print|test_print|test_drawer)(\?|$|\/)/.test(urlStr);
    // النت مقطوع ومعروف (الفحص الدوري أو فشل قريب): ما منحاول نوصل أصلًا — البيع بينحفظ محليًا فورًا
    if (knownOffline() && isRestUrl(urlStr)) {
      if (isSupabaseWrite && !payrollWrite) {
        await enqueue(urlStr, method, opts.headers, opts.body);
        return fakeQueuedResponse();
      }
      throw fastFail();
    }
    const sale = staffWrite || isIdempotentSale(urlStr, opts.body);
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
      if (isSupabaseWrite && !payrollWrite && (!timedOut || sale)) {
        await enqueue(urlStr, method, opts.headers, opts.body);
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

  // تبويب واحد بيرفع. عند كل رد بنعدّل العملية حسب معرّفها على أحدث نسخة من الطابور.
  async function flushQueue() {
    if (flushing) return;
    flushing = true;
    try {
      if (locks) {
        await locks.request(QUEUE_KEY + ":flush", { ifAvailable: true }, (lock) => lock ? drainQueue() : undefined);
      } else {
        await drainQueue();
      }
    } catch (err) {
      if (err.name !== "OfflineStorageError") throw err;
    } finally {
      flushing = false;
    }
  }

  async function drainQueue() {
    // إذا ما قدرنا نحدّث التخزين، ما نبعث نفس العملية مرة ثانية بنفس الجولة.
    const skipped = new Set();
    const refreshed = new Set();
    while (true) {
      const item = loadQueue().find((x) => !skipped.has(x.id));
      if (!item) break;
      // إذا توقف النقل بعد حفظ الرفض، النسخة المرفوضة هي المعتمدة حتى يختار المستخدم.
      if (loadFailed().some(x => x.id === item.id)) {
        await finishItem(item.id);
        continue;
      }
      let res;
      try {
        res = await fetch(item.url, { method: item.method, headers: item.headers, body: item.body });
      } catch (err) {
        break; // لسا ما في نت فعليًا — نتوقف ونعيد المحاولة لاحقًا
      }
      if (res.status === 401) {
        if (refreshed.has(item.id)) break;
        refreshed.add(item.id);
        const cur = await refreshAuthHeader();
        if (!cur) break; // لازم تسجيل دخول من جديد لمزامنة المحفوظ
        if (ownerOf(item) !== cur.userId) {
          // العملية تخص موظف تاني: ما منرسلها بتوكن الموظف الحالي. بتنتظر صاحبها
          skipped.add(item.id);
          continue;
        }
        await editQueue((list) => rewriteQueuedAuth(list, cur.token, cur.userId));
        continue; // نعيد نفس العنصر بالتوكن الجديد
      }
      skipped.add(item.id);
      if (!res.ok) {
        // مشكلة مؤقتة بالسيرفر: منستنى ومنعيد المحاولة لاحقًا
        if (res.status >= 500 || res.status === 408 || res.status === 429) {
          console.error("olv-offline-queue: تعذّرت مزامنة عملية محفوظة محليًا (سيُعاد المحاولة لاحقًا)", item.id, res.status);
          break;
        }
        // السيرفر رفض العملية نفسها (مثلًا خصم أكبر من المسموح، صنف انحذف): ما منحذفها بصمت ولا
        // منخليها توقف كل اللي بعدها — بتنتقل لقائمة «مرفوضة» بتظهر للمستخدم يقرر فيها
        const text = await res.text().catch(() => "");
        let reason = text;
        try { const j = JSON.parse(text); reason = j.message || j.hint || text; } catch (e) { /* نص عادي */ }
        // إغلاق الحساب على جهاز آخر ليس إثباتاً لتسديد هذه الدفعة.
        // الخادم يؤكد الإعادة المطابقة برقم الدفعة نفسه، وأي رفض يظل للمراجعة.
        await finishItem(item.id, {
          failed_at: new Date().toISOString(), status: res.status, reason: String(reason).slice(0, 300),
        });
        continue;
      }
      await finishItem(item.id);
    }
  }

  window.olvStaffSaleOnlineOnly = true;
  window.olvPackagingOnlineOnly = true;
  window.olvCardOnlineOnly = true;
  window.olvSupplierPaymentOnlineOnly = true;
  window.olvReturnsOnlineOnly = true;
  window.olvOrdersOnlineOnly = true;
  window.olvCashOnlineOnly = true;
  window.olvOfflineFetch = offlineAwareFetch;
  window.olvMarkOffline = () => { lastNetFail = Date.now(); };
  window.olvMarkOnline = () => { lastNetFail = 0; };
  window.olvFlushOfflineQueue = flushQueue;
  window.olvOfflineStorageError = () => storageError;
  window.olvPendingTabPayments = () => {
    const pending = [];
    try {
      const failed = new Set(loadFailed().map(x => x.id));
      for (const item of loadQueue()) {
        if (failed.has(item.id) || !/\/rpc\/settle_table_tab(?:_checked|_by_ref)?(?:[/?]|$)/.test(item.url)) continue;
        const b = JSON.parse(item.body);
        pending.push({ref:b.p_payment_ref, ids:[...(b.p_sale_ids || []), ...(b.p_client_refs || []).map(x => "local-" + x)]});
      }
      return pending;
    } catch { return null; }
  };
  window.olvGetOfflineQueueCount = () => {
    try { return loadQueue().length; } catch { return null; }
  };
  window.olvGetOfflineFailed = () => {
    try { return loadFailed(); } catch { return []; }
  };

  // اكتب الوجهة أولًا. إذا انقطع الحفظ بين الخطوتين نعطي الأولوية لقائمة الرفض.
  function resolveFailed(id, retry) {
    return editQueue(list => {
      const failed = loadFailed();
      const item = failed.find(x => x.id === id);
      if (!item) return false;
      const next = list.filter(x => x.id !== id);
      if (retry) {
        ["failed_at", "status", "reason"].forEach(k => delete item[k]);
        next.push(item);
      }
      if (retry || next.length !== list.length) writeList(QUEUE_KEY, next);
      writeList(FAILED_KEY, failed.filter(x => x.id !== id));
      notify(next.length);
      return false;
    });
  }
  window.olvRetryOfflineFailed = async function (id) {
    await resolveFailed(id, true);
    return flushQueue();
  };
  window.olvDiscardOfflineFailed = async id => resolveFailed(id, false);
  window.addEventListener("online", flushQueue);
  window.addEventListener("storage", e => {
    if (e.key === QUEUE_KEY || e.key === FAILED_KEY) notify(window.olvGetOfflineQueueCount());
  });
  notify(window.olvGetOfflineQueueCount());
})();
