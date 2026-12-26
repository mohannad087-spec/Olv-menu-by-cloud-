// استقبال طلبات وتحديثات طلبات (Talabat POS / Delivery Hero Middleware Webhook).
// verify_jwt مطفي لأن المنادي هو خادم طلبات نفسه؛ التحقق يتم عبر TALABAT_WEBHOOK_SECRET
// (إما بتوقيع HMAC-SHA256 على نص الطلب الخام أو برمز Bearer / x-talabat-secret).
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  calcCommission,
  normalizeTalabatOrder,
  talabatEventType,
  verifyTalabatWebhookAuth,
} from "../_shared/talabat.ts";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);

  const secret = (Deno.env.get("TALABAT_WEBHOOK_SECRET") || "").trim();
  if (!secret) {
    return json({ ok: false, error: "TALABAT_WEBHOOK_SECRET غير مضبوط بأسرار Supabase" }, 500);
  }

  const rawBody = await req.text();
  const authorized = await verifyTalabatWebhookAuth(req, rawBody, secret);
  if (!authorized) {
    return json({ ok: false, error: "توقيع أو رمز غير صالح" }, 401);
  }

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return json({ ok: false, error: "إعدادات Supabase ناقصة بالسيرفر" }, 500);
  }

  // deno-lint-ignore no-explicit-any
  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ ok: false, error: "JSON غير صالح" }, 400);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const eventType = talabatEventType(payload);

  if (eventType === "cancel" || eventType === "reject") {
    const extId = String(payload?.token || payload?.id || payload?.orderToken || payload?.code || "").trim();
    if (!extId) return json({ ok: false, error: "معرّف الطلب مفقود" }, 400);
    const nextStatus = eventType === "reject" ? "rejected" : "cancelled";
    const reason = String(payload?.reason || payload?.cancellationReason || "إلغاء من طلبات").slice(0, 300);

    const { data: existing } = await admin
      .from("talabat_orders")
      .select("id, sale_id")
      .eq("talabat_order_id", extId)
      .maybeSingle();

    if (existing?.sale_id) {
      // الطلب انقبل وانسجل بيعه: ما منغيّر حالته تلقائياً، بس منسجّل السبب عشان المالك يراجع المبيعات
      await admin
        .from("talabat_orders")
        .update({
          reject_reason: ("طلبات ألغت الطلب بعد تسجيله — راجع المبيعات: " + reason).slice(0, 300),
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
    } else if (existing) {
      await admin
        .from("talabat_orders")
        .update({
          status: nextStatus,
          reject_reason: reason,
          cancelled_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
    }
    return json({ ok: true, event: eventType, talabat_order_id: extId, had_sale: Boolean(existing?.sale_id) });
  }

  let norm;
  try {
    norm = normalizeTalabatOrder(payload);
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : "فشل تحليل الطلب" }, 400);
  }

  // قراءة إعدادات العمولة لحساب معاينة صافي المبلغ فور وصول الطلب
  const { data: settingsRows } = await admin
    .from("app_settings")
    .select("key, value")
    .in("key", ["talabat_commission_pct", "talabat_commission_basis"]);
  const settings = new Map((settingsRows || []).map((r) => [r.key, r.value]));
  const pct = Number(settings.get("talabat_commission_pct") ?? 20);
  const basis = settings.get("talabat_commission_basis") || "items";
  const grossBasis = basis === "total" ? norm.gross_amount + norm.delivery_fee : norm.gross_amount;
  const calc = calcCommission(grossBasis, pct);

  const row = {
    talabat_order_id: norm.talabat_order_id,
    order_code: norm.order_code,
    vendor_id: norm.vendor_id,
    expedition_type: norm.expedition_type,
    customer_name: norm.customer_name,
    customer_phone: norm.customer_phone,
    delivery_address: norm.delivery_address,
    notes: norm.notes,
    payment_type: norm.payment_type,
    currency: norm.currency,
    gross_amount: norm.gross_amount,
    delivery_fee: norm.delivery_fee,
    commission_pct: calc.pct,
    commission_amount: calc.commission,
    net_amount: calc.net,
    items: norm.items,
    callback_urls: norm.callback_urls,
    raw_payload: payload,
    ordered_at: norm.ordered_at,
  };

  // إدخال آمن بدون تكرار إذا أعاد خادم طلبات الإرسال
  const { data: saved, error } = await admin
    .from("talabat_orders")
    .upsert(row, { onConflict: "talabat_order_id", ignoreDuplicates: true })
    .select("id, talabat_order_id, order_code")
    .maybeSingle();

  if (error) return json({ ok: false, error: error.message }, 500);

  return json({
    ok: true,
    id: saved?.id || null,
    talabat_order_id: norm.talabat_order_id,
    order_code: norm.order_code,
    duplicate: !saved,
  });
});
