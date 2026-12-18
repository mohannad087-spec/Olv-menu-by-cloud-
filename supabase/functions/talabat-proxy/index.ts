// وسيط آمن بين واجهة المحاسبة وواجهة طلبات (Talabat / Delivery Hero Middleware).
// يتحقق من جلسة Supabase وصلاحية المستخدم الفعّال، ينفّذ قبول/رفض/تحديث الطلب في القاعدة،
// ويرسل تحديث الحالة إلى callbackUrls الخاصة بطلبات عند توفّر بيانات الاعتماد.
import { createClient } from "npm:@supabase/supabase-js@2";
import { calcCommission } from "../_shared/talabat.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "content-type": "application/json" },
  });
}

let cachedToken: { token: string; exp: number } | null = null;

async function getTalabatToken(): Promise<string | null> {
  const clientId = (Deno.env.get("TALABAT_CLIENT_ID") || "").trim();
  const clientSecret = (Deno.env.get("TALABAT_CLIENT_SECRET") || "").trim();
  if (!clientId || !clientSecret) return null;

  if (cachedToken && Date.now() < cachedToken.exp - 60_000) {
    return cachedToken.token;
  }

  const authUrl = (
    Deno.env.get("TALABAT_AUTH_URL") ||
    "https://integration-middleware.stg.restaurant-partners.com/v2/login"
  ).trim();

  const form = new URLSearchParams();
  form.set("grant_type", "client_credentials");
  form.set("client_id", clientId);
  form.set("client_secret", clientSecret);
  // بعض بيئات Delivery Hero /v2/login تستخدم username/password أو client_id/client_secret
  if (authUrl.includes("/v2/login")) {
    form.set("username", clientId);
    form.set("password", clientSecret);
  }

  const res = await fetch(authUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`فشل توثيق طلبات (HTTP ${res.status}): ${txt.slice(0, 140)}`);
  }
  const out = await res.json();
  const accessToken = String(out?.access_token || "");
  if (!accessToken) throw new Error("رد التوثيق من طلبات بدون access_token");
  const expiresIn = Math.max(Number(out?.expires_in || 3600), 120);
  cachedToken = { token: accessToken, exp: Date.now() + expiresIn * 1000 };
  return accessToken;
}

async function sendTalabatCallback(url: string | null | undefined, body: Record<string, unknown>) {
  if (!url) return { sent: false, skipped: "no_callback_url" };
  let token: string | null = null;
  try {
    token = await getTalabatToken();
  } catch (e) {
    return { sent: false, error: e instanceof Error ? e.message : "auth_error" };
  }
  if (!token) return { sent: false, skipped: "no_credentials" };

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return { sent: false, status: res.status, error: txt.slice(0, 180) || `HTTP ${res.status}` };
    }
    return { sent: true, status: res.status };
  } catch (e) {
    return { sent: false, error: e instanceof Error ? e.message : "fetch_failed" };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return json({ ok: false, error: "إعدادات Supabase ناقصة بالسيرفر" }, 500);
  }

  const authHeader = req.headers.get("authorization") || "";
  const callerClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !user) return json({ ok: false, error: "جلسة غير صالحة" }, 401);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data: profile } = await admin.from("profiles").select("role, is_active").eq("id", user.id).single();
  if (!profile || profile.is_active === false || !profile.role) {
    return json({ ok: false, error: "غير مصرّح — سجّل دخول بحساب فعّال" }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "طلب غير صالح" }, 400);
  }

  const action = String(body.action || "");

  if (action === "health") {
    return json({
      ok: true,
      webhook_url: `${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/talabat-webhook`,
      configured: {
        webhook_secret: Boolean((Deno.env.get("TALABAT_WEBHOOK_SECRET") || "").trim()),
        client_id: Boolean((Deno.env.get("TALABAT_CLIENT_ID") || "").trim()),
        client_secret: Boolean((Deno.env.get("TALABAT_CLIENT_SECRET") || "").trim()),
      },
    });
  }

  if (action === "accept") {
    const id = String(body.id || "");
    if (!id) return json({ ok: false, error: "id مطلوب" }, 400);

    const { data: orderRow, error: fetchErr } = await admin
      .from("talabat_orders")
      .select("id, callback_urls")
      .eq("id", id)
      .maybeSingle();
    if (fetchErr || !orderRow) return json({ ok: false, error: "الطلب غير موجود" }, 404);

    const { data: rpcOut, error: rpcErr } = await callerClient.rpc("accept_talabat_order", {
      p_order_id: id,
      p_entry_date: typeof body.entry_date === "string" ? body.entry_date : null,
      p_commission_pct: body.commission_pct != null ? Number(body.commission_pct) : null,
    });
    if (rpcErr) return json({ ok: false, error: rpcErr.message }, 400);

    const { data: modeRow } = await admin.from("app_settings").select("value").eq("key", "talabat_test_mode").maybeSingle();
    const isTestMode = modeRow?.value === "true";
    const cbs = (orderRow.callback_urls || {}) as Record<string, string | null>;
    const cb = isTestMode
      ? { sent: false, skipped: "test_mode" }
      : await sendTalabatCallback(cbs.orderAcceptedUrl, { status: "order_accepted" });

    return json({ ok: true, result: rpcOut, talabat_callback: cb });
  }

  if (action === "reject") {
    const id = String(body.id || "");
    if (!id) return json({ ok: false, error: "id مطلوب" }, 400);
    const reason = String(body.reason || "غير متوفر حالياً").slice(0, 300);

    const { data: orderRow } = await admin
      .from("talabat_orders")
      .select("id, callback_urls")
      .eq("id", id)
      .maybeSingle();
    if (!orderRow) return json({ ok: false, error: "الطلب غير موجود" }, 404);

    const { error: rpcErr } = await callerClient.rpc("set_talabat_order_status", {
      p_order_id: id,
      p_status: "rejected",
      p_reason: reason,
    });
    if (rpcErr) return json({ ok: false, error: rpcErr.message }, 400);

    const { data: modeRow } = await admin.from("app_settings").select("value").eq("key", "talabat_test_mode").maybeSingle();
    const isTestMode = modeRow?.value === "true";
    const cbs = (orderRow.callback_urls || {}) as Record<string, string | null>;
    const cb = isTestMode
      ? { sent: false, skipped: "test_mode" }
      : await sendTalabatCallback(cbs.orderRejectedUrl, { status: "order_rejected", reason });

    return json({ ok: true, talabat_callback: cb });
  }

  if (action === "status") {
    const id = String(body.id || "");
    const nextStatus = String(body.status || "");
    if (!id || !nextStatus) return json({ ok: false, error: "id و status مطلوبين" }, 400);

    const { data: orderRow } = await admin
      .from("talabat_orders")
      .select("id, callback_urls")
      .eq("id", id)
      .maybeSingle();
    if (!orderRow) return json({ ok: false, error: "الطلب غير موجود" }, 404);

    const { error: rpcErr } = await callerClient.rpc("set_talabat_order_status", {
      p_order_id: id,
      p_status: nextStatus,
      p_reason: null,
    });
    if (rpcErr) return json({ ok: false, error: rpcErr.message }, 400);

    const { data: modeRow } = await admin.from("app_settings").select("value").eq("key", "talabat_test_mode").maybeSingle();
    const isTestMode = modeRow?.value === "true";
    const cbs = (orderRow.callback_urls || {}) as Record<string, string | null>;
    const cbUrl = nextStatus === "ready" ? cbs.orderPreparedUrl : nextStatus === "picked_up" ? cbs.orderPickedUpUrl : null;
    const cb = isTestMode || !cbUrl
      ? { sent: false, skipped: isTestMode ? "test_mode" : "no_callback_url" }
      : await sendTalabatCallback(cbUrl, { status: nextStatus === "ready" ? "order_prepared" : "order_picked_up" });

    return json({ ok: true, talabat_callback: cb });
  }

  // محاكاة طلب طلبات تجريبي (للمالك والمدير فقط) لتجربة الربط والعمولة والمخزون قبل الربط الفعلي
  if (action === "simulate") {
    if (!["owner", "manager"].includes(profile.role)) {
      return json({ ok: false, error: "المحاكاة للمالك أو المدير فقط" }, 403);
    }
    const { data: prods } = await admin
      .from("products")
      .select("id, name, price")
      .eq("is_active", true)
      .order("sort_order")
      .limit(2);

    const sampleItems = (prods && prods.length ? prods : [{ id: "demo-1", name: "برغر كلاسيك", price: 5.5 }]).map((p, idx) => ({
      code: `SIM-${String(p.id).slice(0, 8)}`,
      name: p.name,
      qty: idx === 0 ? 2 : 1,
      unit_price: Number(p.price) || 5,
      total_price: Number(p.price || 5) * (idx === 0 ? 2 : 1),
      note: idx === 0 ? "طلب تجريبي من محاكاة طلبات" : "",
      toppings: [],
    }));

    const gross = sampleItems.reduce((s, it) => s + it.total_price, 0);
    const { data: pctRow } = await admin.from("app_settings").select("value").eq("key", "talabat_commission_pct").maybeSingle();
    const calc = calcCommission(gross, Number(pctRow?.value ?? 20));
    const codeNum = String(Math.floor(1000 + Math.random() * 9000));
    const simId = `sim-${Date.now()}-${codeNum}`;

    const { data: inserted, error: insErr } = await admin
      .from("talabat_orders")
      .insert({
        talabat_order_id: simId,
        order_code: codeNum,
        vendor_id: "SIM-VENDOR",
        expedition_type: "delivery",
        status: "new",
        customer_name: "زبون تجريبي (طلبات)",
        customer_phone: "0790000000",
        delivery_address: "عمّان، عبدون — طلب محاكاة",
        notes: "طلب تجريبي لاختبار العمولة والمخزون",
        payment_type: "online",
        currency: "JOD",
        gross_amount: calc.gross,
        delivery_fee: 1.5,
        commission_pct: calc.pct,
        commission_amount: calc.commission,
        net_amount: calc.net,
        items: sampleItems,
        callback_urls: {},
        raw_payload: { simulated: true, created_by: user.id },
      })
      .select("id, order_code")
      .single();

    if (insErr) return json({ ok: false, error: insErr.message }, 500);
    return json({ ok: true, id: inserted.id, order_code: inserted.order_code });
  }

  return json({ ok: false, error: "action غير معروف" }, 400);
});
