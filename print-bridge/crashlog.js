// تسجيل أخطاء جسر الطباعة بملف (bridge-errors.log) لمعرفة ليش بيتوقف أو بينعاد تشغيله.
// بيتحمّل قبل البرنامج (node -r ./crashlog.js من package.json)، ومش بيغيّر سلوكه: بس بيسجّل.
//  - START: كل تشغيل، وإذا التشغيل اللي قبله ما سجّل EXIT نظيف → انقتل أو انهار أو انطفى الكمبيوتر
//  - EXIT / SIGNAL: سبب التوقف (إذا انقتل بالقوة من Task Manager ما في إشارة، وبتبان من غياب EXIT)
//  - CRASH: الخطأ اللي وقّف البرنامج (مع الـstack)
//  - LOG: أي سطر من البرنامج فيه خطأ/فشل (✗ ⚠ خطأ فشل تعذّر انقطع Error timeout)
//  - HB: كل 5 دقايق استهلاك الذاكرة (لو في تسريب بيبان)
// الإيقاف: ارجع "start" بـpackage.json لـ"node src/index.js" (بدون -r) وأعد تشغيل الجسر.
const fs = require("fs");
const path = require("path");

const FILE = process.env.OLV_CRASHLOG || path.join(__dirname, "bridge-errors.log");
const stamp = () => new Date().toLocaleString("sv-SE");

function w(msg) {
  try {
    if (fs.existsSync(FILE) && fs.statSync(FILE).size > 2 * 1024 * 1024) fs.renameSync(FILE, FILE + ".old");
    fs.appendFileSync(FILE, `${stamp()} [pid ${process.pid}] ${msg}\n`);
  } catch (_) { /* التسجيل ما لازم يوقّف البرنامج */ }
}

// التشغيل اللي قبله خلص نظيف؟ ملف حالة صغير: "running" وقت التشغيل و"clean" وقت الخروج العادي
// (قراءة آخر أسطر الملف ما بتنفع: الأسطر الدورية HB بتدفن سطر START بعد كم ساعة)
const STATE = FILE + ".state";
try {
  const prev = fs.existsSync(STATE) ? fs.readFileSync(STATE, "utf8").trim() : "";
  if (prev === "running") w("WARN التشغيل السابق انتهى بدون خروج نظيف (انقتل بالقوة / انهار / انطفى الكمبيوتر)");
  fs.writeFileSync(STATE, "running");
} catch (_) { /* تجاهل */ }
w(`START node ${process.version} cwd=${process.cwd()}`);

process.on("uncaughtExceptionMonitor", (err, origin) => w(`CRASH (${origin}) ${err && err.stack ? err.stack : err}`));
process.on("exit", (code) => { w(`EXIT code=${code}`); try { fs.writeFileSync(STATE, "clean"); } catch (_) { /* تجاهل */ } });
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) {
  try { process.on(sig, () => { w(`SIGNAL ${sig}`); process.exit(sig === "SIGINT" ? 130 : 143); }); } catch (_) { /* إشارة مش مدعومة */ }
}

const PATTERN = /✗|⚠|خطأ|فشل|تعذّر|تعذر|انقطع|error|timeout|ECONN|ETIMEDOUT|EHOSTUNREACH/i;
for (const name of ["log", "warn", "error"]) {
  const orig = console[name].bind(console);
  console[name] = (...args) => {
    orig(...args);
    try {
      const text = args.map((a) => (a instanceof Error ? a.stack || a.message : typeof a === "string" ? a : JSON.stringify(a))).join(" ");
      if (name === "error" || PATTERN.test(text)) w(`LOG ${text.slice(0, 600)}`);
    } catch (_) { /* تجاهل */ }
  };
}

setInterval(() => {
  const m = process.memoryUsage();
  w(`HB rss=${Math.round(m.rss / 1048576)}MB heap=${Math.round(m.heapUsed / 1048576)}MB uptime=${Math.round(process.uptime() / 60)}min`);
}, 5 * 60 * 1000).unref();
