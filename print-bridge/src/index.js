// برنامج جسر الطباعة: يعمل باستمرار على جهاز كمبيوتر متصل بنفس شبكة
// المطعم التي تتصل بها الطابعات الحرارية الشبكية، ويراقب جدول print_jobs
// في Supabase (يُنشأ صف فيه تلقائيًا عند كل عملية بيع من شاشة "بيع سريع"
// أو "المبيعات")، ويرسل نسخة مطبخ ونسخة فاتورة للطابعة المناسبة.
// راجع README.md لخطوات التركيب والتشغيل.

const { supabase } = require("./supabase");
const { sendToPrinter } = require("./printer");
const { buildTicketBuffer, buildDrawerBuffer, kitchenCopies, receiptCopies } = require("./escpos");
const { buildKitchenTicket } = require("./ticket-kitchen");
const { saveCache, runLocalQueue, wasPrintedLocally, waitLocalPrint } = require("./offline");
const { buildReceiptTicket } = require("./ticket-receipt");
const { buildCharcoalBuffer } = require("./charcoal");
const { buildCancelTicket, buildTestTicket, buildLayoutSampleTicket } = require("./ticket-extra");

const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS || 1500);
// مهمة تحضير/إلغاء أقدم من هالمدة (مثلاً بعد انقطاع طويل) ما بتنطبع تلقائيًا —
// بتنتظر قرار الكاشير من صفحة الإعدادات، بدل ما تنطبع طلبات قديمة دفعة وحدة
const STALE_MINUTES = Number(process.env.STALE_MINUTES || 15);
// مهمة عالقة بحالة "printing" أكتر من هالمدة = البرنامج انقطع أثناء الطباعة
const PRINTING_TIMEOUT_MINUTES = 2;

function log(...args) {
  console.log(`[${new Date().toLocaleTimeString("ar-EG", { numberingSystem: "latn" })}]`, ...args);
}

// تسجيل نتيجة الطباعة بالسحابة مع إعادة محاولة بالخلفية (بيمنع الخطأ الكاذب «انقطع البرنامج أثناء الطباعة» وقت النت البطيء)
const { createRecorder } = require("./record-retry");
const netwatch = require("./netwatch");
const recorder = createRecorder(supabase, log);

async function loadPrinterSettings() {
  const { data, error } = await supabase
    .from("printer_settings").select("*").eq("id", 1).maybeSingle();
  if (error) throw error;
  const settings = data || {};
  // إعداد بطاقة الفحم (اختياري، بيرجع للافتراضي لو ما انحفظ)
  try {
    const cc = await supabase.from("app_settings").select("value").eq("key", "charcoal_card").maybeSingle();
    if (cc.data) settings.charcoal_card = cc.data.value;
  } catch (_) { /* مش حرج */ }
  return settings;
}

async function loadSaleWithItems(saleId) {
  // created_by_profile!created_by يحدد صراحة عمود created_by (بدل
  // voided_by) لأن sales_entries فيها أكتر من عمود يشير لـprofiles —
  // بدون هالتحديد PostgREST بيرفض الطلب بخطأ "غموض العلاقة"
  const { data, error } = await supabase
    .from("sales_entries")
    .select("*, sale_items(*), created_by_profile:profiles!created_by(full_name)")
    .eq("id", saleId).maybeSingle();
  if (error) throw error;
  return data;
}

async function loadPrinters() {
  const { data, error } = await supabase.from("printers").select("*");
  // الجدول ممكن لسا مو موجود (تحديث البرنامج قبل تشغيل schema-printers-routing.sql)
  // — بهالحالة ما في مهام موزّعة أصلًا والمسار القديم كافي
  if (error && (error.code === "42P01" || error.code === "PGRST205")) return new Map();
  if (error) throw error;
  return new Map((data || []).map((p) => [p.id, p]));
}

// هل للطلب مهام تحضير على أقسام تانية (غير هالطابعة)؟
async function hasOtherStations(job) {
  if (!job.printer_id || !job.sale_id) return false;
  const { data, error } = await supabase
    .from("print_jobs").select("printer_id, status").eq("sale_id", job.sale_id).eq("job_type", "kitchen");
  if (error) return false;
  return (data || []).some((j) => j.printer_id && j.printer_id !== job.printer_id && j.status !== "skipped");
}

// حجز ذرّي: update شرطي (status=pending) — لو نسختين من البرنامج اشتغلوا بنفس
// الوقت، وحدة بس بتنجح بالحجز والتانية بترجع صفر صفوف، فما بتنطبع تذكرة مرتين
let claimWarned = false;
async function claimJob(jobId) {
  const stamp = new Date().toISOString();
  const { data, error } = await supabase
    .from("print_jobs")
    .update({ status: "printing", claimed_at: stamp })
    .eq("id", jobId).eq("status", "pending").select("id");
  // 23514/42703 = ملف schema-print-guards.sql لسا ما انشغّل (حالة printing أو
  // عمود claimed_at مو موجودين) — نكمّل بدون حجز بدل ما تتوقف الطباعة كلها
  if (error && (error.code === "23514" || error.code === "42703")) {
    if (!claimWarned) { log("تحذير: شغّل schema-print-guards.sql لتفعيل الحجز ومنع الطباعة المكررة"); claimWarned = true; }
    return true;
  }
  // مهلة/قطع نت: ممكن السحابة طبّقت الحجز والرد ضاع. بنرجّعها pending لما النت يرجع (record-retry.js) بدل ما تضل عالقة وتنعلّم خطأ
  if (error) { recorder.releaseLater(jobId, stamp); log("تعذّر حجز مهمة الطباعة:", error.message); return false; }
  return !!(data && data.length);
}

// مهمة بقيت "printing" = البرنامج (أو الكهرباء) انقطع بين إرسال التذكرة
// وتسجيل نجاحها. ما منعرف إذا انطبعت، فما منعيد الطباعة تلقائيًا (بتتكرر
// تذكرة) ولا منتجاهلها (بتضيع) — بنحوّلها لـ"error" وبيقرر الكاشير
async function recoverStuckJobs() {
  const cutoff = new Date(Date.now() - PRINTING_TIMEOUT_MINUTES * 60000).toISOString();
  // مهمة نتيجتها بالقايمة (انطبعت وبنعيد تسجيلها) ما بتتحوّل لخطأ كاذب
  const waiting = recorder.ids();
  let q = supabase
    .from("print_jobs")
    .update({ status: "error", error_message: "انقطع البرنامج أثناء الطباعة — تأكد إذا طلعت التذكرة قبل إعادة المحاولة" })
    .eq("status", "printing").lt("claimed_at", cutoff);
  if (waiting.length) q = q.not("id", "in", `(${waiting.join(",")})`);
  const { error } = await q;
  if (error) log("تعذّر فحص المهام العالقة:", error.message);
}

const retryLog = (label) => (attempt, err) => log(`↻ إعادة محاولة "${label}" (${attempt}): ${err.message}`);

// تسجيل النتيجة بنعيده لحد ٣ مرات: لو فشل الطلب (نت بطيء) والتذكرة انطبعت أصلًا، المهمة كانت تضل
// "printing" وبعد دقيقتين تتحول لخطأ كاذب «انقطع البرنامج أثناء الطباعة» مع إنها طلعت
async function markJob(jobId, fields) {
  return recorder.markJob(jobId, fields);
}

// مهمة مرتبطة بطابعة محددة (printer_id) = مسار التوزيع الجديد: الوجهة من
// جدول printers، وأصناف التذكرة محددة مسبقًا بـitem_ids لحظة تسجيل البيع.
// مهمة بدون printer_id = المسار القديم (طابعة مطبخ + طابعة فاتورة من
// printer_settings) لما ما في أي طابعة معرّفة بجدول printers أصلًا
async function processJob(job, settings, printers, saleCache) {
  const printer = job.printer_id ? printers.get(job.printer_id) : null;
  if (job.printer_id && !printer) {
    await markJob(job.id, { status: "error", error_message: "الطابعة المرتبطة بهذه المهمة انحذفت" });
    return;
  }
  const target = printer
    ? { enabled: printer.enabled, ip: printer.ip, port: printer.port }
    : job.job_type === "kitchen"
      ? { enabled: settings.kitchen_enabled, ip: settings.kitchen_ip, port: settings.kitchen_port }
      : { enabled: settings.receipt_enabled, ip: settings.receipt_ip, port: settings.receipt_port };
  const label = printer ? printer.name : (job.job_type === "kitchen" ? "تذكرة المطبخ" : "الفاتورة");
  const isTest = job.job_type === "test";

  if (!target.enabled || !target.ip) {
    await markJob(job.id, { status: "skipped" });
    return;
  }

  // نبدأ تحميل بيانات البيع وفحص الأقسام الثانية بالتوازي مع الحجز (كانت ورا بعض: 3 رحلات للسحابة قبل الطباعة).
  // لو الحجز فشل (نسخة تانية أخدت المهمة) الطلب الزايد بيروح عالفاضي. الأخطاء بتنعالج بمكان استعمالها تحت
  const tStart = Date.now();
  let othersPre = null;
  if (!isTest && job.sale_id) {
    if (!saleCache.has(job.sale_id)) saleCache.set(job.sale_id, loadSaleWithItems(job.sale_id));
    saleCache.get(job.sale_id).catch(() => {});
    if (job.job_type === "kitchen") { othersPre = hasOtherStations(job); othersPre.catch(() => {}); }
  }
  if (!(await claimJob(job.id))) return; // نسخة تانية أخدتها
  const tClaimed = Date.now();

  const ageMinutes = (Date.now() - new Date(job.created_at).getTime()) / 60000;
  if (job.job_type !== "receipt" && ageMinutes > STALE_MINUTES) {
    await markJob(job.id, { status: "stale", error_message: `تأخرت ${Math.round(ageMinutes)} دقيقة — بانتظار قرار الكاشير` });
    log(`⚠ مهمة متأخرة (${Math.round(ageMinutes)} د) على "${label}" — ما انطبعت تلقائيًا`);
    return;
  }

  try {
    // فحص الدرج: بدون ورقة، بس أمر الفتح
    if (isTest && job.test_layout && job.test_layout.drawer_only) {
      await sendToPrinter(target.ip, target.port || 9100, buildDrawerBuffer(), retryLog(label));
      await markJob(job.id, { status: "printed", printed_at: new Date().toISOString(), error_message: null });
      log(`✓ أمر فتح الدرج أُرسل لـ"${label}"`);
      return;
    }
    let canvas;
    // تصميم الطابعة (ticket_layout) — null = الشكل الافتراضي (والمسار القديم بلا طابعات)
    const layout = printer ? printer.ticket_layout : null;
    if (isTest) {
      // مهمة تجريبية بتصميم = مثال كامل بنفس بيانات المعاينة، وإلا اختبار اتصال بسيط
      canvas = job.test_layout
        ? buildLayoutSampleTicket(printer, settings, job.test_layout)
        : buildTestTicket(printer, target);
    } else {
      // نخزّن الوعد (Promise) مش النتيجة: طابعات متوازية لنفس البيعة بتشارك طلب واحد
      if (!saleCache.has(job.sale_id)) {
        saleCache.set(job.sale_id, loadSaleWithItems(job.sale_id));
      }
      const sale = await saleCache.get(job.sale_id);
      if (!sale) throw new Error("تعذّر إيجاد بيانات عملية البيع المرتبطة بهذه المهمة");
      // البيع انطبع أصلًا من سيرفر المحل وقت انقطاع النت، ورجع النت ووصل للسحابة: ما منطبعه مرتين
      // (إعادة الطباعة اليدوية reprint_no بتنطبع عادي)
      // مهمة «إضافة على حساب طاولة»: الرقم المرجعي المحلي هو رقم الإضافة (sale_additions) مش رقم الحساب الأول،
      // وإلا إضافة بعد رجوع النت بتنتجاهل بالغلط لأن الحساب انفتح بدون نت
      let localRef = sale.client_ref;
      if (job.is_addition) {
        localRef = null;
        if (job.item_ids && job.item_ids.length) {
          const { data: add } = await supabase.from("sale_additions").select("client_ref")
            .eq("sale_id", job.sale_id).contains("item_ids", [job.item_ids[0]]).maybeSingle();
          localRef = add ? add.client_ref : null;
        }
      }
      if (!job.reprint_no && !job.bill_kind && (wasPrintedLocally(localRef) || await waitLocalPrint(localRef))) {
        await markJob(job.id, { status: "skipped", error_message: "انطبعت أصلًا وقت انقطاع النت" });
        return;
      }

      const itemIds = job.item_ids ? new Set(job.item_ids) : null;
      const jobItems = (sale.sale_items || []).filter((it) => !itemIds || itemIds.has(it.id));
      if (job.job_type === "kitchen") {
        // أي صنف انلغى بين تسجيل الطلب وطباعة التذكرة ما لازم ينطبع للمطبخ
        const liveItems = jobItems.filter((it) => it.status !== "voided");
        if (!liveItems.length) {
          await markJob(job.id, { status: "skipped", error_message: "كل أصناف هذه التذكرة انلغت قبل الطباعة" });
          return;
        }
        canvas = buildKitchenTicket({ ...sale, sale_items: liveItems, is_addition: !!job.is_addition }, printer ? printer.name : null, await (othersPre || hasOtherStations(job)), layout);
      } else if (job.job_type === "cancel") {
        canvas = buildCancelTicket(sale, printer ? printer.name : null, jobItems, layout);
      } else {
        canvas = buildReceiptTicket(
          sale, settings,
          job.reprint_no ? { no: job.reprint_no, reason: job.reprint_reason || "—", by: job.reprint_by } : null,
          layout,
          job.bill_kind ? { kind: job.bill_kind, by: job.reprint_by } : null
        );
      }
    }

    // درج الكاش موصول بطابعة الكاشير: بينفتح مع فاتورة البيع (مش إعادة الطباعة)
    // وبالطباعة التجريبية حتى تتأكد إنو الدرج شغّال
    const openDrawer = !!(printer && printer.open_drawer &&
      ((job.job_type === "receipt" && !job.reprint_no && !job.bill_kind) || isTest));
    // تذكرة القسم وفاتورة البيع الحقيقيتين (مش تجريبي ولا إعادة طباعة) بتنطبعوا نسختين؛ الإلغاء نسخة وحدة
    const copies = isTest ? 1
      : job.job_type === "kitchen" ? kitchenCopies()
      : job.job_type === "receipt" && !job.reprint_no && !job.bill_kind ? receiptCopies() : 1;
    const tBuilt = Date.now();
    const buffer = buildTicketBuffer(canvas, openDrawer, copies);
    await sendToPrinter(target.ip, target.port || 9100, buffer, retryLog(label));
    const tSent = Date.now();

    // بطاقة فحم لكل أرجيلة مع فاتورة البيع الحقيقية (مش تجريبي ولا إعادة طباعة)؛ فشلها ما بيفشّل الفاتورة
    if (job.job_type === "receipt" && !job.reprint_no && !job.bill_kind && !isTest && printer && printer.kind === "receipt") {
      try {
        const sale = saleCache.has(job.sale_id) ? await saleCache.get(job.sale_id) : null;
        const cards = sale ? buildCharcoalBuffer(sale, settings) : null;
        if (cards) { await sendToPrinter(target.ip, target.port || 9100, cards, retryLog(label)); log(`✓ بطاقات فحم انطبعت على "${label}"`); }
      } catch (e) { log(`⚠ تعذّرت طباعة بطاقة الفحم على "${label}":`, e.message); }
    }

    await markJob(job.id, { status: "printed", printed_at: new Date().toISOString(), error_message: null });
    log(`✓ تمت الطباعة (${job.job_type}) على "${label}"${job.sale_id ? ` لعملية بيع ${job.sale_id}` : ""}${openDrawer ? " + أمر فتح الدرج" : ""}`);
    // أين راح الوقت؟ انتظار بالدور (من إنشاء المهمة لحد ما بدأنا) | حجز | تحميل+تجهيز التذكرة | إرسال للطابعة | حفظ الحالة (بالثواني)
    const sec = (ms) => (ms / 1000).toFixed(1);
    log(`⏱ "${label}": انتظار ${sec(tStart - new Date(job.created_at).getTime())} | حجز ${sec(tClaimed - tStart)} | تجهيز ${sec(tBuilt - tClaimed)} | إرسال ${sec(tSent - tBuilt)} | حفظ ${sec(Date.now() - tSent)}`);
  } catch (err) {
    await markJob(job.id, { status: "error", error_message: err.message });
    log(`✗ فشلت الطباعة على "${label}":`, err.message);
  }
}

// نبضة حياة: بتسمح لواجهة النظام تكتشف لو هالبرنامج توقف (الكمبيوتر انطفى
// أو انقطع نت) وتحذّر الكاشير بدل ما تتراكم الطلبات بصمت
async function sendHeartbeat() {
  const { error } = await supabase
    .from("app_settings").upsert({ key: "print_bridge_heartbeat", value: new Date().toISOString() });
  if (error) log("تعذّر إرسال نبضة الحياة:", error.message);
}

// طلبات سيرفر المحل بحلقة سريعة لحالها: ما بتنتظر السحابة (ولا مهلة النت المفصول) وبتطبع خلال ثانية
const LOCAL_POLL_MS = Number(process.env.LOCAL_POLL_MS || 1000);
async function localTick() {
  try { await runLocalQueue(null, log); } catch (err) { log("خطأ بطباعة الطلبات المحلية:", err.message); }
  finally { setTimeout(localTick, LOCAL_POLL_MS); }
}

// تخفيف الطلبات على السحابة: الإعدادات والطابعات والنبضة والمهام العالقة نادرًا بتتغير،
// فبنجيبها كل دقيقة/نص دقيقة بدل كل فحص. فحص المهام الجديدة بيضل كل POLL_INTERVAL_MS.
const SLOW_REFRESH_MS = Number(process.env.SETTINGS_REFRESH_MS || 60000);
const HEARTBEAT_MS = Number(process.env.HEARTBEAT_MS || 30000);
let cachedSettings = null, cachedPrinters = null, lastSlowRefresh = 0, lastHeartbeat = 0, lastRecover = 0;

// كل طابعة إلها طابور لحالها وما بنستنى آخره: طابعة ما بتستجيب (إعادة محاولة ~10 ثواني) ما بتأخّر مهام الطابعات
// التانية، لا بنفس الدورة ولا بالدورات الجاية. الطابعة المشغولة بتضل مهامها pending وبتنلقط لما تفضى.
// نفس الطابعة بالترتيب، والطابعات المختلفة بالتوازي (كاش + بار + سناكات...)
const busyPrinters = new Set();
const inFlightJobs = new Set(); // مهام انبعتت للطابور ولسا ما خلصت: فحصين متداخلين ما بيعالجوا نفس المهمة
function dispatch(jobs, settings, printers, saleCache) {
  const byPrinter = new Map();
  for (const job of jobs) {
    if (inFlightJobs.has(job.id)) continue;
    const k = job.printer_id || `legacy-${job.job_type === "kitchen" ? "k" : "r"}`;
    if (!byPrinter.has(k)) byPrinter.set(k, []);
    byPrinter.get(k).push(job);
  }
  for (const [k, list] of byPrinter) {
    if (busyPrinters.has(k)) continue;
    busyPrinters.add(k);
    list.forEach((j) => inFlightJobs.add(j.id));
    (async () => {
      try {
        for (const job of list) {
          try { await processJob(job, settings, printers, saleCache); } finally { inFlightJobs.delete(job.id); }
        }
      } catch (err) {
        log("خطأ أثناء معالجة طابور الطابعة:", err.message);
      } finally {
        list.forEach((j) => inFlightJobs.delete(j.id));
        busyPrinters.delete(k);
      }
    })();
  }
}

// الأعمال الدورية (نبضة الحياة، المهام العالقة، إعدادات الطابعات) بحلقة لحالها: لو طلب منها علق مهلته 10 ثواني،
// فما لازم يعطّل فحص المهام الجديدة (كان بنفس الدورة، فطلب معلّق = كل الطابعات بتتأخر)
async function housekeepingTick() {
  try {
    const now = Date.now();
    if (now - lastHeartbeat >= HEARTBEAT_MS) { lastHeartbeat = now; await sendHeartbeat(); }
    await recorder.flush(); // نتائج طباعة لسا ما انسجلت بالسحابة (فاضية غالبًا = بدون أي طلب)
    if (now - lastRecover >= HEARTBEAT_MS) { lastRecover = now; await recoverStuckJobs(); }
    if (!cachedSettings || now - lastSlowRefresh >= SLOW_REFRESH_MS) {
      const settings = await loadPrinterSettings();
      const printers = await loadPrinters();
      cachedSettings = settings; cachedPrinters = printers;
      lastSlowRefresh = Date.now();
      saveCache(settings, printers); // نسخة للطباعة بدون نت
    }
  } catch (err) {
    log("خطأ بالأعمال الدورية:", err.message);
  } finally {
    setTimeout(housekeepingTick, cachedSettings ? 2000 : 1000);
  }
}

// فحص المهام الجديدة: كل POLL_INTERVAL_MS يبدأ فحص جديد بدون ما يستنى اللي قبله، ومهلة الفحص القصيرة POLL_TIMEOUT_MS.
// اتصال معلّق (واي فاي/راوتر) كان بياخد مهلة 10 ثواني قبل ما نعيد المحاولة، فالمهام بتنتظر 20-60 ثانية
const POLL_TIMEOUT_MS = Number(process.env.POLL_TIMEOUT_MS || 4000);
const MAX_PARALLEL_POLLS = 3;
let activePolls = 0, lastPollErrLog = 0;
async function pollOnce() {
  if (!cachedSettings) return; // لسا ما انحمّلت إعدادات الطابعات
  const tQuery = Date.now();
  const { data: jobs, error } = await supabase
    .from("print_jobs").select("*").eq("status", "pending").order("created_at", { ascending: true }).limit(20)
    .abortSignal(AbortSignal.timeout(POLL_TIMEOUT_MS));
  if (error) throw error;
  // اتصال السحابة بطيء = كل شي بيتأخر: بنحكي عنه بالسجل بدل ما نخمّن
  if (Date.now() - tQuery > 2000) log(`⚠ الاتصال بالسحابة بطيء: فحص المهام أخد ${((Date.now() - tQuery) / 1000).toFixed(1)} ثانية`);
  if (jobs && jobs.length) dispatch(jobs, cachedSettings, cachedPrinters, new Map());
}
function pollTick() {
  if (activePolls < MAX_PARALLEL_POLLS) {
    activePolls++;
    pollOnce()
      .catch((err) => {
        // مهلة/قطع نت متكرر: سطر كل 30 ثانية مش كل ثانية ونص
        if (Date.now() - lastPollErrLog > 30000) { lastPollErrLog = Date.now(); log("خطأ أثناء فحص مهام الطباعة:", err.message); }
      })
      .finally(() => { activePolls--; });
  }
  setTimeout(pollTick, POLL_INTERVAL_MS);
}

log("بدء تشغيل برنامج جسر الطباعة...");
log(`يفحص الطلبات الجديدة كل ${POLL_INTERVAL_MS / 1000} ثانية. اتركه يعمل باستمرار.`);
localTick();
housekeepingTick();
pollTick();
// مراقب الشبكة لغرفة المراقبة (راوتر/إنترنت/سيرفر المحل/طابعات): قراءة بس
netwatch.start({ getPrinters: () => cachedPrinters, log });
