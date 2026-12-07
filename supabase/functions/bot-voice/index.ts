// «صوت الرفيق»: صوت بشري طبيعي لرفيق المدقق (assets/audit-bot.js) بدل صوت الجهاز الآلي (أو اللي مش موجود).
// النص بيجي من الرفيق نفسه (ردوده وتنبيهاته) وبيرجع WAV كـ base64. Gemini TTS بنفس مفتاح GEMINI_API_KEY.
// للمالك والمدير فقط، وإله حد طلبات بالدقيقة. ما بيقرا ولا بيكتب إشي بقاعدة البيانات غير التحقق من الحساب.
import { createClient } from "npm:@supabase/supabase-js@2";
import { speak } from "../_shared/tts.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "content-type": "application/json" } });

const hits = new Map<string, number[]>();
function rateLimited(uid: string, max = 30) {
  const now = Date.now();
  const list = (hits.get(uid) || []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(uid, list);
  return list.length > max;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const GEMINI_KEY = Deno.env.get("GEMINI_API_KEY");
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !GEMINI_KEY) return json({ ok: false, error: "إعدادات السيرفر ناقصة" }, 500);

  const callerClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { global: { headers: { Authorization: req.headers.get("authorization") || "" } } });
  const { data: { user }, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !user) return json({ ok: false, error: "جلسة غير صالحة" }, 401);
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { data: profile } = await admin.from("profiles").select("role, is_active").eq("id", user.id).single();
  if (!profile || profile.is_active === false || !["owner", "manager"].includes(profile.role)) return json({ ok: false, error: "للمالك والمدير فقط" }, 403);
  if (rateLimited(user.id)) return json({ ok: false, error: "حكي كتير ورا بعض، استنى دقيقة" }, 429);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ ok: false, error: "طلب غير صالح" }, 400); }
  const text = String(body.text ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/[*_#«»]/g, "").replace(/\s+/g, " ").trim().slice(0, 500);
  if (!text) return json({ ok: false, error: "ما في نص" }, 400);
  const r = await speak(GEMINI_KEY, text, { voice: String(body.voice || ""), tag: "bot-voice" });
  return json(r, r.ok ? 200 : 502);
});
