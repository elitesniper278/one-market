import { Router } from "express";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { prisma } from "../db";
import { requireAuth } from "../security/auth";
import { darajaIsConfigured, darajaCallbackTokenMatches, darajaSourceIpAllowed, initiateDarajaStkPush } from "../daraja-client";

const router = Router();
const flwBase = "https://api.flutterwave.com/v3";
const flutterwaveConfigured = () => process.env.PAYMENT_PROVIDER === "flutterwave" && Boolean(process.env.FLW_SECRET_KEY && process.env.FLW_SECRET_HASH);
const configured = () => flutterwaveConfigured() || darajaIsConfigured();
// Keep all monetary arithmetic in integer minor units; never round through JS Number.
const money = (minor: bigint) => `${minor / 100n}.${String(minor % 100n).padStart(2,"0")}`;
function amountToMinor(value: unknown): bigint | null {
  const raw = typeof value === "number" && Number.isFinite(value) ? value.toFixed(2) : String(value ?? "");
  const match = /^(\d{1,16})(?:\.(\d{1,2}))?$/.exec(raw);
  if (!match) return null;
  return BigInt(match[1] ?? "0") * 100n + BigInt((match[2] ?? "").padEnd(2,"0") || "0");
}
const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

async function flw<T>(path: string, init: RequestInit = {}): Promise<T> {
  const key = process.env.FLW_SECRET_KEY;
  if (!key) throw new Error("payment_provider_not_configured");
  const response = await fetch(`${flwBase}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers || {}) },
    signal: AbortSignal.timeout(15000)
  });
  const body = await response.json().catch(() => ({})) as any;
  if (!response.ok || body.status === "error") throw new Error("payment_provider_request_failed");
  return body as T;
}

async function verifyAndApply(transactionId: string, txRef: string) {
  const attempt = await prisma.paymentAttempt.findUnique({ where: { txRef }, include: { order: true } });
  if (!attempt) return { applied: false, reason: "unknown_reference" };
  if (attempt.status === "SUCCESSFUL") return { applied: true, alreadyProcessed: true };
  const result = await flw<any>(`/transactions/${encodeURIComponent(transactionId)}/verify`, { method: "GET" });
  const tx = result.data;
  const expected = attempt.expectedAmountMinor;
  const actual = amountToMinor(tx?.amount);
  const valid = tx?.status === "successful" && String(tx?.tx_ref) === attempt.txRef &&
    String(tx?.currency) === attempt.currency && actual !== null && actual === expected;

  if (!valid) {
    // Never let an unrelated or still-pending transaction change this attempt.
    if (String(tx?.tx_ref) !== attempt.txRef || tx?.status === "pending") return { applied: false, reason: "not_verified" };
    await prisma.paymentAttempt.update({ where: { id: attempt.id }, data: {
      status: tx?.status === "successful" ? "REVIEW_REQUIRED" : "FAILED",
      providerTransactionId: String(transactionId), failureCode: "verification_mismatch", verifiedAt: new Date()
    }});
    return { applied: false, reason: "verification_mismatch" };
  }

  // Claim this payment attempt first; only a live attempt may transition an order.
  // The order transition is the single-winner gate across all checkout attempts.
  const outcome = await prisma.$transaction(async (db) => {
    const claimed = await db.paymentAttempt.updateMany({
      where: { id: attempt.id, status: { in: ["INITIATED", "PENDING", "FAILED"] } },
      data: { status: "SUCCESSFUL", providerTransactionId: String(transactionId), verifiedAt: new Date() }
    });
    if (claimed.count !== 1) {
      const existing = await db.paymentAttempt.findUnique({ where: { id: attempt.id }, select: { status: true, providerTransactionId: true } });
      return existing?.status === "SUCCESSFUL" && existing.providerTransactionId === String(transactionId) ? "duplicate" : "manual_review";
    }
    const changedOrder = await db.order.updateMany({
      where: { id: attempt.orderId, status: "PENDING_PAYMENT", provider: null, providerPaymentRef: null },
      data: { status: "PAID", provider: "flutterwave", providerPaymentRef: String(transactionId) }
    });
    if (changedOrder.count === 1) return "applied";
    await db.paymentAttempt.updateMany({
      where: { id: attempt.id, status: "SUCCESSFUL", providerTransactionId: String(transactionId) },
      data: { status: "REVIEW_REQUIRED", failureCode: "order_already_paid_or_closed" }
    });
    return "manual_review";
  }, { isolationLevel: "Serializable" });
  return { applied: outcome === "applied" || outcome === "duplicate", manualReview: outcome === "manual_review", reason: outcome === "manual_review" ? "order_already_paid_or_closed" : undefined };
}

const orderSchema = z.object({ listingId: z.string().min(1).max(100), quantity: z.number().int().min(1).max(1000000), acceptHoldTerms: z.literal(true) }).strict();
// Explicit pilot request flow. No money is collected, held, protected or released.
// It is available only after non-payment Kenya launch checks have been approved.
router.post("/orders/request", requireAuth, async (req, res, next) => {
  try {
    const input = z.object({ listingId: z.string().min(1).max(100), quantity: z.number().int().min(1).max(1000000), acceptNoPaymentPilotTerms: z.literal(true) }).strict().parse(req.body);
    const listing = await prisma.listing.findUnique({ where: { id: input.listingId }, include: { seller: true } });
    if (!listing || listing.status !== "ACTIVE" || !["VERIFIED_INDIVIDUAL", "VERIFIED_BUSINESS", "TRUSTED"].includes(listing.seller.status) || listing.stock < input.quantity) return res.status(409).json({ error: "listing_unavailable" });
    if (listing.seller.userId === req.session.userId) return res.status(403).json({ error: "cannot_buy_own_listing" });
    if (input.quantity < listing.minimumOrderQuantity || input.quantity % listing.orderMultiple !== 0) return res.status(400).json({ error: "quantity_below_moq_or_not_in_order_multiple", minimumOrderQuantity: listing.minimumOrderQuantity, orderMultiple: listing.orderMultiple });
    const inspectionThresholdKes = Number(process.env.HIGH_VALUE_INSPECTION_THRESHOLD_KES || 50000);
    if (Number.isFinite(inspectionThresholdKes) && inspectionThresholdKes > 0 && listing.priceMinor >= BigInt(Math.round(inspectionThresholdKes * 100))) {
      const passed = await prisma.qualityInspection.findFirst({ where: { listingId: listing.id, buyerId: req.session.userId!, orderId: null, status: "PASSED", completedAt: { gte: new Date(Date.now() - 30 * 864e5) } }, select: { id: true } });
      if (!passed) return res.status(409).json({ error: "independent_inspection_required", thresholdKes: inspectionThresholdKes });
    }
    if (listing.nextAvailableDate && listing.nextAvailableDate.getTime() > Date.now()) return res.status(409).json({ error: "supply_not_yet_available", nextAvailableDate: listing.nextAvailableDate });
    const gate = await prisma.countryGate.findUnique({ where: { code: listing.countryCode } });
    if (!gate || gate.status !== "APPROVED" || !gate.privacyReviewed || !gate.taxReviewed || !gate.consumerLawReviewed || !gate.productSafetyReviewed || !gate.logisticsReviewed) return res.status(403).json({ error: "pilot_market_not_enabled" });
    if (listing.countryCode !== "KE" || listing.currency !== "KES") return res.status(403).json({ error: "pilot_market_not_enabled" });
    const subtotal = listing.priceMinor * BigInt(input.quantity);
    const commission = (subtotal * 500n + 5000n) / 10000n;
    const order = await prisma.$transaction(async db => {
      const stock = await db.listing.updateMany({ where: { id: listing.id, status: "ACTIVE", stock: { gte: input.quantity } }, data: { stock: { decrement: input.quantity } } });
      if (stock.count !== 1) throw new Error("listing_unavailable");
      return db.order.create({ data: { buyerId: req.session.userId!, sellerId: listing.sellerId, countryCode: listing.countryCode, currency: listing.currency,
        subtotalMinor: subtotal, commissionBps: 500, commissionMinor: commission, status: "PENDING_PAYMENT", provider: "PILOT_NO_PAYMENT",
        items: { create: { listingId: listing.id, titleSnapshot: listing.title, unitPriceMinor: listing.priceMinor, quantity: input.quantity } } },
        select: { id: true, subtotalMinor: true, commissionMinor: true, currency: true, status: true, provider: true } });
    });
    await prisma.auditEvent.create({ data: { actorId: req.session.userId, action: "pilot_order_request_no_payment", targetType: "Order", targetId: order.id, metadata: { noPaymentProtection: true, commissionBps: 500 } } });
    res.status(201).json({ ...order, subtotalMinor: order.subtotalMinor.toString(), commissionMinor: order.commissionMinor.toString(), noPaymentProtection: true,
      notice: "This is an order request only. No payment was taken. ONE MARKET payment protection, escrow, refunds and payout handling do not apply. Agree delivery and payment directly under the pilot terms." });
  } catch (e: any) { if (e?.message === "listing_unavailable") return res.status(409).json({ error: "listing_unavailable" }); next(e); }
});

router.post("/orders", requireAuth, async (req, res, next) => {
  try {
    // Do not reserve inventory or create unpaid orders while no provider is selected.
    if (!configured()) return res.status(503).json({ error: "payment_provider_not_configured" });
    const input = orderSchema.parse(req.body);
    const listing = await prisma.listing.findUnique({ where: { id: input.listingId }, include: { seller: true } });
    if (!listing || listing.status !== "ACTIVE" || !["VERIFIED_INDIVIDUAL", "VERIFIED_BUSINESS", "TRUSTED"].includes(listing.seller.status) || listing.stock < input.quantity) return res.status(409).json({ error: "listing_unavailable" });
    const inspectionThresholdKes = Number(process.env.HIGH_VALUE_INSPECTION_THRESHOLD_KES || 50000);
    if (Number.isFinite(inspectionThresholdKes) && inspectionThresholdKes > 0 && listing.priceMinor >= BigInt(Math.round(inspectionThresholdKes*100))) {
      const passed = await prisma.qualityInspection.findFirst({where:{listingId:listing.id,buyerId:req.session.userId!,orderId:null,status:"PASSED",completedAt:{gte:new Date(Date.now()-30*864e5)}},orderBy:{completedAt:"desc"},select:{id:true,completedAt:true,reportReference:true}});
      if(!passed)return res.status(409).json({error:"independent_inspection_required",thresholdKes:inspectionThresholdKes,inspectionRoute:"/api/producer-services/inspections",note:"For high-value listings, request and pass an independent inspection before checkout. Inspection availability is not guaranteed until an inspector accepts the request."});
    }
    if(input.quantity < listing.minimumOrderQuantity || input.quantity % listing.orderMultiple !== 0) return res.status(400).json({error:"quantity_below_moq_or_not_in_order_multiple",minimumOrderQuantity:listing.minimumOrderQuantity,orderMultiple:listing.orderMultiple,unitLabel:listing.unitLabel});
    if(listing.nextAvailableDate && listing.nextAvailableDate.getTime()>Date.now()) return res.status(409).json({error:"supply_not_yet_available",nextAvailableDate:listing.nextAvailableDate});
    if (listing.seller.userId === req.session.userId) return res.status(403).json({ error: "cannot_buy_own_listing" });
    const gate = await prisma.countryGate.findUnique({ where: { code: listing.countryCode } });
    if (!gate || gate.status !== "APPROVED" || !gate.paymentApproved || !gate.privacyReviewed || !gate.taxReviewed || !gate.consumerLawReviewed || !gate.productSafetyReviewed || !gate.logisticsReviewed) return res.status(403).json({ error: "market_not_enabled" });
    if (listing.countryCode !== "KE" || listing.currency !== "KES") return res.status(403).json({ error: "payment_market_not_enabled" });
    const subtotal = listing.priceMinor * BigInt(input.quantity);
    const commission = (subtotal * 500n + 5000n) / 10000n;
    const order = await prisma.$transaction(async (db) => {
      const stock = await db.listing.updateMany({ where: { id: listing.id, status: "ACTIVE", stock: { gte: input.quantity } }, data: { stock: { decrement: input.quantity } } });
      if (stock.count !== 1) throw new Error("listing_unavailable");
      return db.order.create({ data: {
        buyerId: req.session.userId!, sellerId: listing.sellerId, countryCode: listing.countryCode,
        currency: listing.currency, subtotalMinor: subtotal, commissionBps: 500, commissionMinor: commission,
        status: "PENDING_PAYMENT", items: { create: { listingId: listing.id, titleSnapshot: listing.title, unitPriceMinor: listing.priceMinor, quantity: input.quantity } }
      }, select: { id: true, subtotalMinor: true, commissionMinor: true, currency: true, status: true } });
    });
    await prisma.auditEvent.create({ data: { actorId: req.session.userId, action: "hold_terms_accepted_v1", targetType: "Order", targetId: order.id, metadata: {} } });
    res.status(201).json({ ...order, subtotalMinor: order.subtotalMinor.toString(), commissionMinor: order.commissionMinor.toString() });
  } catch (e: any) { if (e?.message === "listing_unavailable") return res.status(409).json({ error: "listing_unavailable" }); next(e); }
});

router.post("/checkout", requireAuth, async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: "payment_provider_not_configured" });
    const input = z.object({ orderId: z.string().min(1).max(100), phone: z.string().min(9).max(20).optional() }).strict().parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.session.userId! }, select: { email: true, displayName: true } });
    const order = await prisma.order.findFirst({ where: { id: input.orderId, buyerId: req.session.userId!, status: "PENDING_PAYMENT", provider: null, countryCode: "KE", currency: "KES" }, include: { items: true } });
    if (!order || !user) return res.status(404).json({ error: "payable_order_not_found" });
    if (process.env.PAYMENT_PROVIDER === "daraja") {
      if (!darajaIsConfigured()) return res.status(503).json({ error: "daraja_not_configured" });
      if (!input.phone) return res.status(400).json({ error: "mpesa_phone_required" });
      const existing = await prisma.paymentAttempt.findFirst({ where: { orderId: order.id, provider: "daraja", status: { in: ["INITIATED", "PENDING"] } }, orderBy: { createdAt: "desc" } });
      if (existing) {
        if (existing.providerCheckoutId) return res.status(200).json({ provider: "daraja", status: "pending", orderId: order.id, reused: true, message: "Check your phone for the M-Pesa prompt." });
        return res.status(409).json({ error: "checkout_already_initializing" });
      }
      const txRef = `OM-${order.id}-${randomUUID()}`;
      const attempt = await prisma.paymentAttempt.create({ data: { orderId: order.id, provider: "daraja", txRef, expectedAmountMinor: order.subtotalMinor, currency: "KES", status: "INITIATED" } });
      try {
        const callbackToken = process.env.DARAJA_CALLBACK_TOKEN!;
        const callbackUrl = `${process.env.APP_ORIGIN}/api/payments/webhooks/daraja?token=${encodeURIComponent(callbackToken)}`;
        const pushed = await initiateDarajaStkPush({ orderId: order.id, amountMinor: order.subtotalMinor, phone: String(input.phone || ""), callbackUrl });
        await prisma.paymentAttempt.update({ where: { id: attempt.id }, data: { providerCheckoutId: pushed.checkoutRequestId, status: "PENDING" } });
        return res.status(201).json({ provider: "daraja", status: "pending", orderId: order.id, message: pushed.customerMessage || "Check your phone and enter your M-Pesa PIN to approve the payment." });
      } catch (error) {
        await prisma.paymentAttempt.updateMany({ where: { id: attempt.id, status: "INITIATED" }, data: { status: "FAILED", failureCode: "daraja_checkout_start_failed" } });
        throw error;
      }
    }
    if (!flutterwaveConfigured()) return res.status(503).json({ error: "payment_provider_not_configured" });
    // Reuse an existing live checkout attempt instead of creating another payment link
    // for repeated clicks/retries. A pending attempt without a URL needs staff reconciliation.
    const existingAttempt = await prisma.paymentAttempt.findFirst({where:{orderId:order.id,provider:"flutterwave",status:{in:["INITIATED","PENDING"]}},orderBy:{createdAt:"desc"}});
    if(existingAttempt){
      if(existingAttempt.checkoutUrl){res.status(200).json({checkoutUrl:existingAttempt.checkoutUrl,txRef:existingAttempt.txRef,provider:"flutterwave",paymentMethods:["M-Pesa","Cards"],reused:true});return;}
      res.status(409).json({error:"checkout_already_initializing",note:"A payment attempt is already being prepared. Retry shortly or contact support if it remains pending."});return;
    }
    const txRef = `OM-${order.id}-${randomUUID()}`;
    const attempt = await prisma.paymentAttempt.create({ data: { orderId: order.id, provider: "flutterwave", txRef, expectedAmountMinor: order.subtotalMinor, currency: order.currency, status: "INITIATED" } });
    const response = await flw<any>("/payments", { method: "POST", body: JSON.stringify({
      tx_ref: txRef, amount: money(order.subtotalMinor), currency: "KES",
      redirect_url: `${process.env.APP_ORIGIN}/payment-return.html`,
      payment_options: process.env.FLW_PAYMENT_OPTIONS || "card, mpesa",
      customer: { email: user.email, name: user.displayName },
      customizations: { title: "ONE MARKET", description: `Order ${order.id}` },
      meta: { order_id: order.id }
    }) });
    const checkoutUrl = response?.data?.link;
    let safeCheckout = false;
    try { const parsed = new URL(checkoutUrl); safeCheckout = parsed.protocol === "https:" && parsed.hostname === "checkout.flutterwave.com"; } catch {}
    if (!safeCheckout) throw new Error("invalid_checkout_url");
    await prisma.paymentAttempt.update({ where: { id: attempt.id }, data: { checkoutUrl, status: "PENDING" } });
    res.status(201).json({ checkoutUrl, txRef, provider: "flutterwave", paymentMethods: ["M-Pesa", "Cards"] });
  } catch (e) { next(e); }
});

// Flutterwave sends a secret hash in `verif-hash`. We verify the transaction server-side
// before changing any order state; the webhook payload itself is never trusted as proof.
router.post("/webhooks/flutterwave", async (req, res) => {
  const secret = process.env.FLW_SECRET_HASH; const signature = req.get("verif-hash") || "";
  if (!secret || !safeEqual(signature, secret)) return res.status(401).end();
  const data = req.body?.data ?? req.body;
  const isV3RefundWebhook = data?.id !== undefined && (data.AmountRefunded !== undefined || data.amount_refunded !== undefined) && data.FlwRef;
  if ((req.body?.event === "refund.completed" || isV3RefundWebhook) && data?.id !== undefined) {
    try {
      const refund = await prisma.refundRequest.findFirst({ where: { providerRefundId: String(data.id), status: "PROCESSING" } });
      if (!refund) return res.status(200).end();
      const providerStatus = String(data.status || "unknown").toLowerCase();
      const amountValue = data.amount_refunded ?? data.AmountRefunded;
      const actualMinor = amountToMinor(amountValue);
      const finalSuccess = ["completed-bank-transfer","completed-momo","completed-mpgs","completedmpgs","completed-offline","completed-preauth","succeeded"].includes(providerStatus);
      const finalFailure = ["failed","cancelled"].includes(providerStatus);
      if ((finalSuccess || finalFailure) && actualMinor !== null && actualMinor !== refund.amountMinor) {
        await prisma.auditEvent.create({data:{action:"flutterwave_refund_amount_mismatch",targetType:"RefundRequest",targetId:refund.id,metadata:{providerRefundStatus:providerStatus}}});
        return res.status(200).end();
      }
      await prisma.$transaction(async db => {
        const changed = await db.refundRequest.updateMany({where:{id:refund.id,status:"PROCESSING",providerRefundId:String(data.id)},data:{providerRefundStatus:providerStatus,status:finalSuccess?"SUCCEEDED":finalFailure?"FAILED":"PROCESSING"}});
        if (!changed.count) return;
        await db.auditEvent.create({data:{action:finalSuccess?"flutterwave_refund_confirmed":finalFailure?"flutterwave_refund_failed":"flutterwave_refund_status_updated",targetType:"RefundRequest",targetId:refund.id,metadata:{providerRefundStatus:providerStatus}}});
        if (finalSuccess) {
          const order=await db.order.findUnique({where:{id:refund.orderId},select:{subtotalMinor:true}});
          const totals=await db.refundRequest.aggregate({where:{orderId:refund.orderId,status:"SUCCEEDED"},_sum:{amountMinor:true}});
          if(order&&(totals._sum.amountMinor??0n)>=order.subtotalMinor) await db.order.updateMany({where:{id:refund.orderId,status:{not:"REFUNDED"}},data:{status:"REFUNDED"}});
        }
      });
      return res.status(200).end();
    } catch {
      console.error("flutterwave_refund_webhook_failed");
      return res.status(503).json({error:"refund_webhook_processing_failed"});
    }
  }
  if (req.body?.event !== "charge.completed" || !data?.id || !data?.tx_ref) return res.status(200).end();
  try { await verifyAndApply(String(data.id), String(data.tx_ref)); return res.status(200).end(); }
  catch (e) { console.error("flutterwave_webhook_processing_failed", { message: "verification_or_database_error" }); return res.status(503).json({error:"webhook_processing_failed"}); }
});

// Daraja callbacks are accepted only with the unguessable callback token and configured source-IP allowlist.
// The callback payload is checked against the stored checkout ID and exact expected KES amount.
router.post("/webhooks/daraja", async (req, res) => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  if (!darajaCallbackTokenMatches(token) || !darajaSourceIpAllowed(req.ip)) return res.status(401).end();
  const callback = req.body?.Body?.stkCallback;
  const checkoutId = typeof callback?.CheckoutRequestID === "string" ? callback.CheckoutRequestID : "";
  if (!checkoutId) return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
  try {
    const attempt = await prisma.paymentAttempt.findFirst({ where: { provider: "daraja", providerCheckoutId: checkoutId }, include: { order: true } });
    if (!attempt) return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
    if (attempt.status === "SUCCESSFUL") return res.status(200).json({ ResultCode: 0, ResultDesc: "Already processed" });
    const resultCode = Number(callback?.ResultCode);
    if (resultCode !== 0) {
      await prisma.paymentAttempt.updateMany({ where: { id: attempt.id, status: { in: ["INITIATED", "PENDING"] } }, data: { status: "FAILED", failureCode: `daraja_result_${Number.isFinite(resultCode) ? resultCode : "unknown"}` } });
      return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
    }
    const items = Array.isArray(callback?.CallbackMetadata?.Item) ? callback.CallbackMetadata.Item : [];
    const meta = Object.fromEntries(items.filter((x: any) => x && typeof x.Name === "string").map((x: any) => [x.Name, x.Value]));
    const paidAmount = Number(meta.Amount);
    const receipt = typeof meta.MpesaReceiptNumber === "string" ? meta.MpesaReceiptNumber : "";
    const valid = Number.isSafeInteger(paidAmount) && BigInt(paidAmount) * 100n === attempt.expectedAmountMinor &&
      attempt.currency === "KES" && /^[A-Z0-9]{8,20}$/.test(receipt);
    if (!valid) {
      await prisma.paymentAttempt.updateMany({ where: { id: attempt.id, status: { in: ["INITIATED", "PENDING"] } }, data: { status: "REVIEW_REQUIRED", failureCode: "daraja_callback_amount_or_receipt_mismatch" } });
      return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted for review" });
    }
    const outcome = await prisma.$transaction(async db => {
      const claimed = await db.paymentAttempt.updateMany({ where: { id: attempt.id, status: { in: ["INITIATED", "PENDING"] } }, data: { status: "SUCCESSFUL", providerTransactionId: receipt, verifiedAt: new Date() } });
      if (claimed.count !== 1) return "duplicate";
      const changed = await db.order.updateMany({ where: { id: attempt.orderId, status: "PENDING_PAYMENT", provider: null, providerPaymentRef: null }, data: { status: "PAID", provider: "daraja", providerPaymentRef: receipt } });
      if (changed.count === 1) return "applied";
      await db.paymentAttempt.updateMany({ where: { id: attempt.id, status: "SUCCESSFUL", providerTransactionId: receipt }, data: { status: "REVIEW_REQUIRED", failureCode: "order_already_paid_or_closed" } });
      return "review";
    }, { isolationLevel: "Serializable" });
    return res.status(200).json({ ResultCode: 0, ResultDesc: outcome === "applied" ? "Accepted" : "Accepted for reconciliation" });
  } catch {
    console.error("daraja_callback_processing_failed");
    return res.status(503).json({ error: "callback_processing_failed" });
  }
});

// Browser redirect is informational only. A successful-looking query string cannot mark an order paid.
router.get("/return", async (req, res, next) => {
  try {
    const txRef = z.string().min(1).max(200).safeParse(req.query.tx_ref);
    const transactionId = z.string().min(1).max(100).safeParse(req.query.transaction_id);
    if (!txRef.success || !transactionId.success || !/^\d{1,30}$/.test(transactionId.data)) return res.status(400).json({ error: "payment_reference_missing" });
    const attempt = await prisma.paymentAttempt.findUnique({ where: { txRef: txRef.data }, include: { order: true } });
    if (!attempt || attempt.order.buyerId !== req.session.userId) return res.status(404).json({ error: "payment_not_found" });
    const result = await verifyAndApply(transactionId.data, txRef.data);
    res.json({ orderId: attempt.orderId, payment: result.applied ? "verified" : "not_verified", note: "Only server-verified payments update order status." });
  } catch (e) { next(e); }
});

export default router;
