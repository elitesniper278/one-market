import { Router } from "express";
import { createHmac } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../db";
import { requireAuth, requireRole } from "../security/auth";

const router = Router();
const owner = [requireAuth, requireRole("ADMIN")];
const staff = [requireAuth, requireRole("ADMIN", "MODERATOR")];
const refundBlocks = { status: { in: ["REQUESTED", "UNDER_REVIEW", "APPROVED", "PROCESSING"] as any } };
const codeFor = (id: string) => String(createHmac("sha256", process.env.SESSION_SECRET!).update(`delivery:${id}`).digest().readUInt32BE(0) % 10_000).padStart(4, "0");
const guesses = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, keyGenerator: req => `code:${req.session.userId}:${req.params.id}` });

router.get("/orders/:id/delivery-code", requireAuth, async (req, res, next) => { try {
  const order = await prisma.order.findFirst({ where: { id: String(req.params.id), buyerId: req.session.userId!, status: "DELIVERED" } });
  if (!order) return res.status(404).json({ error: "no_order_awaiting_delivery" });
  res.setHeader("Cache-Control", "no-store, private");
  res.json({ code: codeFor(order.id) });
} catch (e) { next(e); } });

router.post("/orders/:id/redeem-code", requireAuth, guesses, async (req, res, next) => { try {
  const { code } = z.object({ code: z.string().regex(/^\d{4}$/) }).strict().parse(req.body);
  const order = await prisma.order.findFirst({ where: { id: String(req.params.id), seller: { userId: req.session.userId! }, status: "DELIVERED", refundRequests: { none: refundBlocks } } });
  if (!order || code !== codeFor(order.id)) return res.status(409).json({ error: "code_or_order_not_accepted" });
  const now = new Date();
  const changed = await prisma.order.updateMany({ where: { id: order.id, status: order.status, refundRequests: { none: refundBlocks } }, data: { status: "COMPLETED", buyerConfirmedAt: now, deliveryEvidenceAt: order.deliveryEvidenceAt ?? now } });
  if (!changed.count) return res.status(409).json({ error: "order_state_changed" });
  await prisma.delivery.updateMany({ where: { orderId: order.id }, data: { status: "DELIVERED", deliveredAt: now } });
  res.json({ status: "COMPLETED" });
} catch (e) { next(e); } });

router.get("/admin/complaints", ...owner, async (_req, res, next) => { try {
  const items = await prisma.complaint.findMany({ where: { status: { in: ["OPEN", "TRIAGED", "IN_PROGRESS"] } }, include:{messages:{orderBy:{createdAt:"asc"},take:30,select:{id:true,senderId:true,body:true,staffReply:true,createdAt:true}}}, orderBy: { createdAt: "asc" }, take: 100 });
  const notes = await prisma.auditEvent.findMany({ where: { action: "complaint_triaged", targetId: { in: items.map(c => c.id) } } });
  res.json(items.map(c => ({ ...c, sla:{firstResponseOverdue:!c.firstResponseAt&&Date.now()>c.firstResponseDueAt.getTime(),resolutionOverdue:Date.now()>c.resolutionTargetAt.getTime(),firstResponseDueAt:c.firstResponseDueAt,resolutionTargetAt:c.resolutionTargetAt}, aiSummary: (notes.find(n => n.targetId === c.id)?.metadata as any)?.summary ?? null })));
} catch (e) { next(e); } });

router.post("/admin/complaints/:id/reply", ...staff, async(req,res,next)=>{try{const input=z.object({body:z.string().trim().min(2).max(2000)}).strict().parse(req.body);const complaint=await prisma.complaint.findUnique({where:{id:String(req.params.id)}});if(!complaint)return res.status(404).json({error:"complaint_not_found"});if(["RESOLVED","CLOSED"].includes(complaint.status))return res.status(409).json({error:"complaint_closed"});const now=new Date();const message=await prisma.$transaction(async db=>{const m=await db.complaintMessage.create({data:{complaintId:complaint.id,senderId:req.session.userId!,body:input.body,staffReply:true}});await db.complaint.update({where:{id:complaint.id},data:{firstResponseAt:complaint.firstResponseAt??now,lastResponseAt:now,status:"IN_PROGRESS"}});await db.auditEvent.create({data:{actorId:req.session.userId,action:"complaint_staff_reply",targetType:"Complaint",targetId:complaint.id}});return m;});res.status(201).json({id:message.id,createdAt:message.createdAt,firstResponseRecorded:!complaint.firstResponseAt});}catch(e){next(e);}});
router.post("/admin/complaints/:id/resolve", ...owner, async (req, res, next) => { try {
  const done = await prisma.complaint.updateMany({ where: { id: String(req.params.id) }, data: { status: "RESOLVED" } });
  res.status(done.count ? 200 : 404).json({ resolved: Boolean(done.count) });
} catch (e) { next(e); } });

router.post("/admin/reviews/:id/decision", ...staff, async (req, res, next) => { try {
  const { decision } = z.object({ decision: z.enum(["publish", "reject"]) }).strict().parse(req.body);
  const done = await prisma.review.updateMany({ where: { id: String(req.params.id), status: "PENDING" }, data: { status: decision === "publish" ? "PUBLISHED" : "REJECTED" } });
  res.status(done.count ? 200 : 409).json({ updated: Boolean(done.count) });
} catch (e) { next(e); } });

router.get("/admin/weekly-summary", ...owner, async (_req, res, next) => { try {
  const since = new Date(Date.now() - 7 * 864e5);
  const [sales, pilotCompleted, complaints, disputes] = await Promise.all([
    // Pilot orders never collect money; exclude them from turnover and commission reporting.
    prisma.order.groupBy({ by: ["currency"], where: { status: "COMPLETED", provider: { in: ["flutterwave", "daraja"] }, buyerConfirmedAt: { gte: since } }, _count: true, _sum: { subtotalMinor: true, commissionMinor: true } }),
    prisma.order.count({ where: { status: "COMPLETED", provider: "PILOT_NO_PAYMENT", buyerConfirmedAt: { gte: since } } }),
    prisma.complaint.count({ where: { createdAt: { gte: since } } }),
    prisma.dispute.count({ where: { createdAt: { gte: since } } })
  ]);
  res.json({ since, complaints, disputes, pilotCompleted, sales: sales.map(s => ({ currency: s.currency, completed: s._count, totalMinor: String(s._sum.subtotalMinor ?? 0), commissionMinor: String(s._sum.commissionMinor ?? 0) })) });
} catch (e) { next(e); } });

router.get("/admin/money", ...owner, async (_req, res, next) => { try {
  const [refunds, payments, waiting] = await Promise.all([
    prisma.refundRequest.findMany({ where: { status: "APPROVED" }, take: 100 }),
    prisma.paymentAttempt.findMany({ where: { status: "REVIEW_REQUIRED" }, take: 100 }),
    prisma.order.findMany({ where: { status: "DELIVERED", deliveryEvidenceAt: { lt: new Date(Date.now() - 72 * 3600_000) } }, take: 100 })
  ]);
  res.json({
    unconfirmed: waiting.map(o => ({ id: o.id, orderId: o.id, amountMinor: String(o.subtotalMinor) })),
    refunds: refunds.map(r => ({ id: r.id, orderId: r.orderId, amountMinor: String(r.amountMinor) })),
    payments: payments.map(p => ({ id: p.id, orderId: p.orderId, amountMinor: String(p.expectedAmountMinor), txRef: p.txRef }))
  });
} catch (e) { next(e); } });

// Records money the owner has ALREADY returned in the provider's dashboard. It does not move money.
router.post("/admin/money/:kind/:id/done", ...owner, async (req, res, next) => { try {
  const { reference } = z.object({ reference: z.string().trim().min(5).max(150) }).strict().parse(req.body);
  const kind = z.enum(["refund", "payment", "unconfirmed"]).parse(req.params.kind); const id = String(req.params.id);
  const ok = await prisma.$transaction(async db => {
    if (kind === "unconfirmed") {
      if (!(await db.order.updateMany({ where: { id, status: "DELIVERED", refundRequests: { none: refundBlocks } }, data: { status: "COMPLETED" } })).count) return false;
    } else if (kind === "refund") {
      const refund = await db.refundRequest.findUnique({ where: { id }, include: { order: true } });
      if (!refund || !(await db.refundRequest.updateMany({ where: { id, status: "APPROVED" }, data: { status: "SUCCEEDED", providerRefundRef: reference } })).count) return false;
      const paid = await db.refundRequest.aggregate({ where: { orderId: refund.orderId, status: "SUCCEEDED" }, _sum: { amountMinor: true } });
      if ((paid._sum.amountMinor ?? 0n) >= refund.order.subtotalMinor) await db.order.update({ where: { id: refund.orderId }, data: { status: "REFUNDED" } });
    } else if (!(await db.paymentAttempt.updateMany({ where: { id, status: "REVIEW_REQUIRED" }, data: { status: "REFUNDED" } })).count) return false;
    await db.auditEvent.create({ data: { actorId: req.session.userId, action: `${kind}_returned`, targetType: kind, targetId: id, metadata: { reference } } });
    return true;
  });
  res.status(ok ? 200 : 409).json({ recorded: ok });
} catch (e) { next(e); } });

// A paid order the seller has not accepted within 48 hours is cancelled and queued for refund.
async function cancelUnaccepted() {
  const cutoff = new Date(Date.now() - 48 * 3600_000);
  const pilotLate = await prisma.order.findMany({ where: { status: "PENDING_PAYMENT", provider: "PILOT_NO_PAYMENT", createdAt: { lt: cutoff } }, include: { items: true }, take: 100 });
  for (const order of pilotLate) try { await prisma.$transaction(async db => {
    const claimed = await db.order.updateMany({ where: { id: order.id, status: "PENDING_PAYMENT", provider: "PILOT_NO_PAYMENT" }, data: { status: "CANCELLED" } });
    if (!claimed.count) return;
    for (const item of order.items) await db.listing.update({ where: { id: item.listingId }, data: { stock: { increment: item.quantity } } });
    await db.auditEvent.create({ data: { action: "pilot_order_expired", targetType: "Order", targetId: order.id, metadata: { noPayment: true } } });
  }); } catch { console.error("pilot_order_expiry_failed", { orderId: order.id }); }
  const late = await prisma.order.findMany({ where: { status: { in: ["PAID", "ACCEPTED"] }, updatedAt: { lt: cutoff }, refundRequests: { none: {} } }, include: { items: true }, take: 100 });
  for (const order of late) try { await prisma.$transaction(async db => {
    const claimed = await db.order.updateMany({ where: { id: order.id, status: order.status }, data: { status: "CANCELLED" } });
    if (!claimed.count) return;
    for (const item of order.items) await db.listing.update({ where: { id: item.listingId }, data: { stock: { increment: item.quantity } } });
    await db.refundRequest.create({ data: { orderId: order.id, requestedById: order.buyerId, amountMinor: order.subtotalMinor, reason: "Seller did not accept the order within 48 hours." } });
  }); } catch { console.error("unaccepted_cancel_failed", { orderId: order.id }); }
}

const featureSchema = z.object({ feature: z.enum(["featured_listing", "sales_reports", "verification_badge", "delivery_help"]) }).strict();
router.post("/seller/features", requireAuth, async (req, res, next) => { try {
  const { feature } = featureSchema.parse(req.body);
  const seller = await prisma.sellerProfile.findUnique({ where: { userId: req.session.userId! } });
  if (!seller) return res.status(403).json({ error: "seller_account_required" });
  const data = { actorId: req.session.userId, action: "feature_interest", targetType: "SellerProfile", targetId: seller.id };
  const earlier = await prisma.auditEvent.findMany({ where: data });
  if (!earlier.some(e => (e.metadata as any)?.feature === feature)) await prisma.auditEvent.create({ data: { ...data, metadata: { feature } } });
  res.status(201).json({ recorded: true });
} catch (e) { next(e); } });

router.get("/admin/feature-interest", ...owner, async (_req, res, next) => { try {
  const rows = await prisma.auditEvent.findMany({ where: { action: "feature_interest" }, take: 200 });
  res.json(rows.map(r => ({ sellerId: r.targetId, feature: (r.metadata as any)?.feature })));
} catch (e) { next(e); } });

// Releases abandoned stock. Delivery is never completed on the seller's word alone.
export async function sweepOrders() {
  await cancelUnaccepted();
  // After 72 hours, complete a delivered order only if no dispute or active refund was reported.
  // This is a workflow completion rule, NOT a money transfer or seller payout.
  const deliveryCutoff = new Date(Date.now() - 72 * 3600_000);
  const dueDeliveries = await prisma.order.findMany({
    where: { status: "DELIVERED", deliveryEvidenceAt: { lt: deliveryCutoff }, dispute: null, refundRequests: { none: refundBlocks } },
    select: { id: true }, take: 100
  });
  for (const order of dueDeliveries) try {
    await prisma.$transaction(async db => {
      const changed = await db.order.updateMany({
        where: { id: order.id, status: "DELIVERED", deliveryEvidenceAt: { lt: deliveryCutoff }, dispute: null, refundRequests: { none: refundBlocks } },
        data: { status: "COMPLETED" }
      });
      if (changed.count === 1) await db.auditEvent.create({ data: {
        action: "delivery_auto_completed_after_72h", targetType: "Order", targetId: order.id,
        metadata: { noDisputeOrActiveRefund: true, sellerPayoutTriggered: false }
      } });
    }, { isolationLevel: "Serializable" });
  } catch { console.error("delivery_auto_completion_failed", { orderId: order.id }); }
  const stale = await prisma.order.findMany({ where: { status: "PENDING_PAYMENT", provider: { not: "PILOT_NO_PAYMENT" }, createdAt: { lt: new Date(Date.now() - 60 * 60_000) }, payments: { none: { OR: [{ status: { in: ["SUCCESSFUL", "REVIEW_REQUIRED"] } }, { createdAt: { gte: new Date(Date.now() - 60 * 60_000) } }] } } }, include: { items: true }, take: 100 });
  for (const order of stale) try { await prisma.$transaction(async db => {
    const claimed = await db.order.updateMany({ where: { id: order.id, status: "PENDING_PAYMENT" }, data: { status: "CANCELLED" } });
    if (claimed.count) for (const item of order.items) await db.listing.update({ where: { id: item.listingId }, data: { stock: { increment: item.quantity } } });
  }); } catch { console.error("stale_order_release_failed", { orderId: order.id }); }
}
export default router;
