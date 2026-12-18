// أدوات مشتركة لدوال طلبات (talabat-webhook و talabat-proxy)

export interface NormalizedTalabatItem {
  code: string;
  name: string;
  qty: number;
  unit_price: number;
  total_price: number;
  note: string;
  toppings: { code: string; name: string; price: number }[];
}

export interface NormalizedTalabatOrder {
  talabat_order_id: string;
  order_code: string;
  vendor_id: string | null;
  expedition_type: "delivery" | "pickup";
  customer_name: string | null;
  customer_phone: string | null;
  delivery_address: string | null;
  notes: string | null;
  payment_type: "cash" | "online";
  currency: string;
  gross_amount: number;
  delivery_fee: number;
  items: NormalizedTalabatItem[];
  callback_urls: {
    orderAcceptedUrl: string | null;
    orderRejectedUrl: string | null;
    orderPreparedUrl: string | null;
    orderPickedUpUrl: string | null;
  };
  ordered_at: string;
}

export function round2(v: unknown): number {
  return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
}

export function calcCommission(gross: number, pct: number) {
  const g = Math.max(round2(gross), 0);
  const p = Math.min(Math.max(Number(pct) || 0, 0), 100);
  const commission = round2((g * p) / 100);
  const net = Math.max(round2(g - commission), 0);
  return { gross: g, pct: round2(p), commission, net };
}

export function talabatEventType(raw: Record<string, unknown>): "cancel" | "reject" | "dispatch" {
  const s = String(raw?.status || raw?.event || raw?.type || raw?.orderStatus || "").toLowerCase();
  if (s.includes("cancel")) return "cancel";
  if (s.includes("reject")) return "reject";
  return "dispatch";
}

// deno-lint-ignore no-explicit-any
export function normalizeTalabatOrder(raw: any): NormalizedTalabatOrder {
  if (!raw || typeof raw !== "object") throw new Error("حمولة طلب غير صالحة");
  const talabatOrderId = String(raw.token || raw.id || raw.orderToken || raw.code || raw.native_id || "").trim();
  if (!talabatOrderId) throw new Error("معرّف طلب طلبات مفقود");

  const orderCode = String(raw.shortCode || raw.code || raw.display_id || raw.native_id || talabatOrderId)
    .replace(/^#/, "")
    .trim();

  const expRaw = String(raw.expeditionType || raw.type || raw.fulfillmentType || "delivery").toLowerCase();
  const expeditionType: "delivery" | "pickup" =
    expRaw.includes("pickup") || expRaw.includes("takeaway") || expRaw.includes("collect") ? "pickup" : "delivery";

  // deno-lint-ignore no-explicit-any
  const srcItems: any[] = Array.isArray(raw.products)
    ? raw.products
    : Array.isArray(raw.cart?.items)
      ? raw.cart.items
      : Array.isArray(raw.items)
        ? raw.items
        : [];

  const items: NormalizedTalabatItem[] = srcItems.map((it) => {
    const qty = Math.max(Number(it.quantity ?? it.qty ?? 1) || 1, 0);
    // deno-lint-ignore no-explicit-any
    const topSrc: any[] = it.selectedToppings || it.toppings || it.selected_options || it.options || [];
    const toppings = Array.isArray(topSrc)
      ? topSrc
          .map((t) => ({
            code: String(t.remoteCode || t.sku || t.id || t.name || "").trim(),
            name: String(t.name || t.title || "").trim(),
            price: round2(t.price ?? t.unitPrice ?? 0),
          }))
          .filter((t) => t.name)
      : [];
    const toppingsUnit = toppings.reduce((s, t) => s + t.price, 0);
    const unitRaw = it.unitPrice ?? it.unit_price ?? it.paidPrice ?? it.price;
    const unitPrice = unitRaw != null
      ? round2(unitRaw)
      : qty > 0 && it.total_price != null
        ? round2(Number(it.total_price) / qty)
        : 0;
    const totalRaw = it.total_price ?? it.totalPrice;
    const totalPrice = totalRaw != null ? round2(totalRaw) : round2((unitPrice + toppingsUnit) * qty);
    const name = String(it.name || it.title || it.label || "صنف طلبات").trim();
    const code = String(it.remoteCode || it.sku || it.id || it.productId || name).trim();
    const toppingsText = toppings.map((t) => t.name).join("، ");
    const baseNote = String(it.comment || it.special_instructions || it.note || "").trim();
    const note = [toppingsText ? `إضافات: ${toppingsText}` : "", baseNote].filter(Boolean).join(" | ");
    return { code, name, qty, unit_price: unitPrice, total_price: totalPrice, note, toppings };
  });

  const itemsSum = round2(items.reduce((s, it) => s + Number(it.total_price || 0), 0));
  const priceObj = raw.price || raw.cart || {};
  const deliveryFee = round2(priceObj.deliveryFee ?? priceObj.delivery_fee ?? raw.delivery?.deliveryFee ?? 0);
  const subTotalRaw = priceObj.subTotal ?? priceObj.total_item_price ?? priceObj.totalNet;
  const grossAmount = subTotalRaw != null ? round2(subTotalRaw) : itemsSum;

  const payRaw = String(raw.payment?.type || raw.paymentType || "online").toLowerCase();
  const paymentType: "cash" | "online" = payRaw.includes("cash") || payRaw.includes("cod") ? "cash" : "online";

  const addrObj = raw.delivery?.address || raw.delivery_address || raw.address;
  let deliveryAddress: string | null = null;
  if (typeof addrObj === "string") {
    deliveryAddress = addrObj.trim() || null;
  } else if (addrObj && typeof addrObj === "object") {
    const parts = [
      addrObj.city,
      addrObj.area,
      addrObj.street,
      addrObj.building ? `مبنى ${addrObj.building}` : "",
      addrObj.floor ? `طابق ${addrObj.floor}` : "",
      addrObj.apartment || addrObj.flatNumber ? `شقة ${addrObj.apartment || addrObj.flatNumber}` : "",
      addrObj.deliveryInstructions || addrObj.instructions || "",
    ].filter(Boolean);
    deliveryAddress = parts.join("، ") || null;
  }

  const c = raw.customer;
  const customerName = c
    ? String(c.name || [c.firstName || c.first_name, c.lastName || c.last_name].filter(Boolean).join(" ")).trim() || null
    : null;

  const comments = [
    raw.comments?.customerComment,
    raw.comments?.vendorComment,
    raw.notes,
    raw.special_instructions,
  ].map((x) => String(x || "").trim()).filter(Boolean);

  const cbs = raw.callbackUrls || {};
  return {
    talabat_order_id: talabatOrderId,
    order_code: orderCode,
    vendor_id: raw.platformRestaurant?.id ? String(raw.platformRestaurant.id) : (raw.vendor_id ? String(raw.vendor_id) : null),
    expedition_type: expeditionType,
    customer_name: customerName,
    customer_phone: String(c?.mobilePhone || c?.phone || "").trim() || null,
    delivery_address: deliveryAddress,
    notes: comments.join(" | ") || null,
    payment_type: paymentType,
    currency: String(priceObj.currency || raw.currency || "JOD").trim() || "JOD",
    gross_amount: grossAmount,
    delivery_fee: deliveryFee,
    items,
    callback_urls: {
      orderAcceptedUrl: cbs.orderAcceptedUrl || null,
      orderRejectedUrl: cbs.orderRejectedUrl || null,
      orderPreparedUrl: cbs.orderPreparedUrl || null,
      orderPickedUpUrl: cbs.orderPickedUpUrl || null,
    },
    ordered_at: raw.createdAt || raw.ordered_at || new Date().toISOString(),
  };
}

// مقارنة ثابتة الزمن لمنع هجمات التوقيت عند فحص الأسرار والتواقيع
export function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

export async function hmacSha256Hex(secret: string, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifyTalabatWebhookAuth(req: Request, rawBody: string, secret: string): Promise<boolean> {
  const sigHeader =
    req.headers.get("x-signature") ||
    req.headers.get("x-dh-signature") ||
    req.headers.get("x-talabat-signature") ||
    req.headers.get("x-hub-signature-256");

  if (sigHeader) {
    const provided = sigHeader.trim().replace(/^sha256=/i, "").toLowerCase();
    const expected = await hmacSha256Hex(secret, rawBody);
    return timingSafeEqualStr(provided, expected);
  }

  const staticHeader =
    req.headers.get("x-talabat-secret") ||
    (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");

  if (staticHeader) {
    return timingSafeEqualStr(staticHeader.trim(), secret);
  }
  return false;
}
