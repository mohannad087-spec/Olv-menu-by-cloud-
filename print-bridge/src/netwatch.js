// مراقب الشبكة لغرفة المراقبة: كل ~١٥ ثانية بيفحص الراوتر والإنترنت وسيرفر المحل والطابعات من كمبيوتر المحل
// وبيكتب النتيجة بجدول app_settings (المفتاح shop_network_status) عشان صفحة المراقبة تعرضها من أي مكان،
// وبيسجّل كل انقطاع (من متى لمتى) بجدول device_outages. للقراءة والمراقبة بس: ما بيغيّر أي إعداد.
const net = require("net");
const dns = require("dns").promises;
const { execFile } = require("child_process");
const { supabase } = require("./supabase");

const EVERY_MS = Number(process.env.NETWATCH_MS || 15000);
const ROUTER_IP = process.env.ROUTER_IP || "192.168.0.1";
const LOCAL_URL = String(process.env.LOCAL_SERVER_URL || "http://127.0.0.1:8080").replace(/\/+$/, "");
const SERIES_MAX = 40;        // آخر ~١٠ دقايق من قياسات الإنترنت (لرسمة النبض)
const DEBOUNCE_FAILS = 2;     // فشلين ورا بعض = انقطاع (بدل ما نسجّل كل رمشة)
const MIN_OUTAGE_MS = 30000;  // أقصر من هيك ما بنسجّله

// فحص منفذ TCP: الاتصال أو الرفض (ECONNREFUSED) معناه الجهاز حيّ، والمهلة معناها ميّت
function tcpProbe(ip, port, timeout = 1500) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const s = new net.Socket();
    let done = false;
    const end = (ok) => { if (done) return; done = true; s.destroy(); resolve({ ok, ms: ok ? Date.now() - t0 : null }); };
    s.setTimeout(timeout, () => end(false));
    s.once("error", (e) => end(e && e.code === "ECONNREFUSED"));
    s.connect(port, ip, () => end(true));
  });
}

// فحص الطابعات بالـping (ICMP) مش بفتح اتصال على منفذ الطباعة 9100: الطابعة بتقبل اتصال واحد بنفس الوقت، وأي اتصال فحص
// ممكن يتصادم مع طباعة حقيقية أو يعلّق المنفذ. الـping ما بيلمس المنفذ أبدًا. الرد الحقيقي لازم يكون فيه TTL=
// (رسالة «Destination host unreachable» من الراوتر مش رد من الطابعة)
function pingProbe(ip, timeout = 1500) {
  return new Promise((resolve) => {
    const args = process.platform === "win32" ? ["-n", "1", "-w", String(timeout), ip] : ["-c", "1", "-W", String(Math.ceil(timeout / 1000)), ip];
    execFile("ping", args, { timeout: timeout + 2000, windowsHide: true }, (err, stdout) => {
      const out = String(stdout || "");
      if (!/TTL=/i.test(out)) return resolve({ ok: false, ms: null });
      const m = /time[=<]\s*([\d.]+)\s*ms/i.exec(out);
      resolve({ ok: true, ms: m ? Math.round(Number(m[1])) : 1 });
    });
  });
}

async function httpProbe(url, timeout = 4000) {
  const t0 = Date.now();
  try {
    await fetch(url, { method: "GET", signal: AbortSignal.timeout(timeout) }); // أي رد = الشبكة وصلت
    return { ok: true, ms: Date.now() - t0 };
  } catch (_) { return { ok: false, ms: null }; }
}

async function firstAlive(ip, ports) {
  const rs = await Promise.all(ports.map((p) => tcpProbe(ip, p)));
  const alive = rs.filter((r) => r.ok).sort((a, b) => a.ms - b.ms)[0];
  return alive || { ok: false, ms: null };
}

// حالة كل قناة بالذاكرة: lastOk = آخر فحص ناجح، fails = فشل متتالي، down = معلنة منقطعة
const chan = {};
const pendingOutages = []; // انقطاعات لسا ما انكتبت بالسحابة (مثلاً أثناء انقطاع النت نفسه)
function track(key, label, ok, now) {
  const c = chan[key] || (chan[key] = { lastOk: now, fails: 0, down: false, label });
  if (ok) {
    if (c.down && now - c.lastOk >= MIN_OUTAGE_MS) pendingOutages.push({ device: key, label, offline_from: new Date(c.lastOk).toISOString(), online_at: new Date(now).toISOString() });
    c.down = false; c.fails = 0; c.lastOk = now;
  } else {
    c.fails++;
    if (c.fails >= DEBOUNCE_FAILS) c.down = true;
  }
}

async function flushOutages(log) {
  while (pendingOutages.length) {
    const { error } = await supabase.from("device_outages").insert(pendingOutages[0]);
    if (error) { log("netwatch: تعذّر تسجيل انقطاع:", error.message); return; }
    pendingOutages.shift();
  }
}

function start({ getPrinters, log }) {
  const series = [];
  let started = false;

  async function once() {
    const now = Date.now();
    // الجسر بيحفظ الطابعات كـMap (id → طابعة)، فبناخد القيم؛ ولو وصلت مصفوفة بتشتغل كمان
    const list = getPrinters();
    const printers = (list instanceof Map ? [...list.values()] : list || []).filter((p) => p.enabled && p.ip);
    const [router, sb, cf, dnsMs, local, devs] = await Promise.all([
      firstAlive(ROUTER_IP, [80, 443, 53]),
      httpProbe(`${process.env.SUPABASE_URL}/auth/v1/health`),
      httpProbe("https://1.1.1.1/cdn-cgi/trace"),
      (async () => { const t0 = Date.now(); try { await dns.lookup("supabase.co"); return Date.now() - t0; } catch (_) { return null; } })(),
      (async () => {
        const t0 = Date.now();
        try {
          const r = await fetch(`${LOCAL_URL}/_local/ping`, { signal: AbortSignal.timeout(2500) });
          const j = await r.json();
          return { ok: !!j.ok, ms: Date.now() - t0, online: !!j.online, paired: !!j.paired, print_pending: Number(j.print_pending) || 0 };
        } catch (_) { return { ok: false, ms: null, online: false, paired: false, print_pending: 0 }; }
      })(),
      Promise.all(printers.map(async (p) => { const r = await pingProbe(p.ip, 1500); return { id: p.id, name: p.name, ok: r.ok, ms: r.ms }; })),
    ]);
    const internetOk = sb.ok || cf.ok;
    track("net:router", "الراوتر", router.ok, now);
    track("net:internet", "الإنترنت", internetOk, now);
    track("local-server", "سيرفر المحل", local.ok, now);
    series.push(sb.ok ? sb.ms : null);
    while (series.length > SERIES_MAX) series.shift();

    const status = {
      v: 1, at: new Date(now).toISOString(),
      router: { ip: ROUTER_IP, ok: router.ok, ms: router.ms },
      internet: { ok: internetOk, supabase_ms: sb.ms, cloudflare_ms: cf.ms, dns_ms: dnsMs, series },
      local, devices: devs,
    };
    // لو النت مقطوع الكتابة بتفشل وهاد طبيعي، الانقطاع بينكتب لما يرجع
    const { error } = await supabase.from("app_settings").upsert({ key: "shop_network_status", value: JSON.stringify(status) });
    if (error) log("netwatch: تعذّر كتابة الحالة:", error.message);
    else await flushOutages(log);
  }

  async function loop() {
    try { await once(); } catch (e) { log("netwatch:", e.message); }
    finally { setTimeout(loop, EVERY_MS); }
  }

  // عند تشغيل البرنامج: لو آخر حالة قديمة (أكتر من ٣ دقايق) يعني الجسر كان واقف، بنسجّل فترة التوقف
  async function recordRestart() {
    try {
      const { data } = await supabase.from("app_settings").select("value").eq("key", "shop_network_status").maybeSingle();
      const prev = data && data.value ? new Date(JSON.parse(data.value).at).getTime() : 0;
      if (prev && Date.now() - prev > 180000) {
        pendingOutages.push({ device: "print-bridge", label: "جسر الطباعة", offline_from: new Date(prev).toISOString(), online_at: new Date().toISOString() });
      }
    } catch (_) { /* قراءة بس */ }
  }

  if (started) return;
  started = true;
  recordRestart().finally(loop);
}

module.exports = { start };
