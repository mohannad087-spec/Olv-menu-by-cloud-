// تسجيل نتيجة الطباعة بالسحابة مع إعادة محاولة بالخلفية.
// المشكلة: التذكرة تنطبع، وبعدين النت يقطع لحظة تسجيل «تمت الطباعة» (3 محاولات سريعة تفشل)، فالمهمة بتضل
// "printing" وبعد دقيقتين recoverStuckJobs بتحوّلها لخطأ كاذب «انقطع البرنامج أثناء الطباعة» مع إنها طلعت.
// الحل: النتيجة بتنحفظ بالذاكرة وبنعيد تسجيلها كل دورة لحد ما ينجح (حتى نص ساعة)، ومهمة بهالقايمة ما بتتحوّل لخطأ كاذب.
// ملف لحاله: تحديث الجسر من الإنترنت (update.bat) ما بيمسحه، بس ما بيستعمله إلا إذا index.js بيستدعيه.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_AGE_MS = 30 * 60 * 1000;
const UPDATE_TIMEOUT_MS = 8000;

function createRecorder(supabase, log) {
  const pending = new Map(); // jobId -> { fields, since }

  async function tryUpdate(jobId, fields) {
    let q = supabase.from("print_jobs").update(fields).eq("id", jobId);
    if (typeof q.abortSignal === "function") q = q.abortSignal(AbortSignal.timeout(UPDATE_TIMEOUT_MS));
    const { error } = await q;
    return error || null;
  }

  async function markJob(jobId, fields) {
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const err = await tryUpdate(jobId, fields);
        if (!err) { pending.delete(jobId); return; }
        lastErr = err;
      } catch (e) { lastErr = e; }
      if (attempt < 3) await sleep(500 * attempt);
    }
    pending.set(jobId, { fields, since: Date.now() });
    log("تعذّر تحديث حالة مهمة الطباعة (بنعيد المحاولة بالخلفية، ما رح تنعلّم خطأ):", lastErr && lastErr.message);
  }

  // حجز المهمة انتهت مهلته: ممكن السحابة طبّقت الحجز (status=printing) والرد ضاع بالنت، والجسر بيعتبر الحجز فشل ومش رح يطبعها،
  // فالمهمة بتضل «قيد الطباعة» لحد ما تنعلّم خطأ بعد دقيقتين. بنرجّعها pending لما النت يرجع، بشرط تكون لسا بنفس ختم حجزنا بالضبط
  // (لو حدا تاني حجزها أو انطبعت ما بنلمسها)
  const orphans = new Map(); // jobId -> { stamp, since }
  function releaseLater(jobId, stamp) { orphans.set(jobId, { stamp, since: Date.now() }); }
  async function flushOrphans() {
    for (const [jobId, rec] of [...orphans]) {
      if (Date.now() - rec.since > 10 * 60 * 1000) { orphans.delete(jobId); continue; }
      let q = supabase.from("print_jobs").update({ status: "pending", claimed_at: null })
        .eq("id", jobId).eq("status", "printing").eq("claimed_at", rec.stamp).select("id");
      if (typeof q.abortSignal === "function") q = q.abortSignal(AbortSignal.timeout(UPDATE_TIMEOUT_MS));
      let res;
      try { res = await q; } catch (e) { res = { error: e }; }
      if (res.error) return; // النت لسا مقطوع: نعيد المحاولة بالدورة الجاية
      orphans.delete(jobId);
      if (res.data && res.data.length) log(`↩ رجّعنا مهمة انحجزت بدون ما ترد السحابة (${jobId}) لتنطبع بالدورة الجاية`);
    }
  }

  // بتنادى كل دورة أعمال دورية؛ لو النت لسا مقطوع بتوقف عند أول فشل بدل ما تجرب الكل
  async function flush() {
    await flushOrphans();
    for (const [jobId, rec] of [...pending]) {
      if (Date.now() - rec.since > MAX_AGE_MS) {
        pending.delete(jobId);
        log(`تخلّينا عن تسجيل نتيجة مهمة (أكتر من نص ساعة): ${jobId} → ${rec.fields.status}`);
        continue;
      }
      let err;
      try { err = await tryUpdate(jobId, rec.fields); } catch (e) { err = e; }
      if (err) return;
      pending.delete(jobId);
      log(`✓ انسجلت نتيجة مهمة متأخرة (${rec.fields.status}) بعد ${Math.round((Date.now() - rec.since) / 1000)} ثانية: ${jobId}`);
    }
  }

  return { markJob, flush, releaseLater, ids: () => [...pending.keys(), ...orphans.keys()], size: () => pending.size + orphans.size };
}

module.exports = { createRecorder };
