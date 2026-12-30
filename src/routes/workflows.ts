import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { requireAuth, requireRole } from "../security/auth";
import { flutterwaveApiEnabled, fetchFlutterwaveRefund, initiateFlutterwaveRefund, listFlutterwaveSettlements } from "../flutterwave-client";

const router = Router();
const admin = requireAuth;
const isAdmin = requireRole("ADMIN", "MODERATOR");
const isOwner = requireRole("ADMIN"); // money decisions
const note = z.string().trim().min(3).max(1000);
const jsonSafe = (value: any): any => {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(jsonSafe);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, jsonSafe(child)]));
  }
  return value;
};

const verificationSchema=z.object({documentType:z.enum(["GOVERNMENT_ID","BUSINESS_REGISTRATION","TAX_REGISTRATION","ADDRESS_PROOF"]),provider:z.string().trim().min(2).max(80),providerReference:z.string().trim().min(8).max(200)}).strict();
router.post("/seller/verification",requireAuth,async(req,res,next)=>{try{
  const input=verificationSchema.parse(req.body);const seller=await prisma.sellerProfile.findUnique({where:{userId:req.session.userId!}});if(!seller)return res.status(404).json({error:"seller_application_required"});
  const record=await prisma.sellerVerification.create({data:{sellerId:seller.id,documentType:input.documentType,providerReference:input.providerReference,status:"PENDING"}});
  await prisma.sellerProfile.update({where:{id:seller.id},data:{verificationProvider:input.provider,verificationReference:input.providerReference}});
  res.status(201).json({id:record.id,status:record.status,message:"Reference recorded. Staff must verify it with the identity provider; do not submit raw identity documents here."});
}catch(e){next(e);}});

// Seller operations: seller ownership is checked on every mutation.
router.post("/seller/orders/:id/accept", requireAuth, async (req,res,next)=>{try{
  const order=await prisma.order.findFirst({where:{id:String(req.params.id),seller:{userId:req.session.userId}},select:{id:true,status:true,provider:true}});
  if(!order)return res.status(404).json({error:"order_not_found"});
  const paidReady=order.status==="PAID";
  const pilotReady=order.status==="PENDING_PAYMENT"&&order.provider==="PILOT_NO_PAYMENT";
  if(!paidReady&&!pilotReady)return res.status(409).json({error:"order_not_ready_for_acceptance"});
  const changed=await prisma.order.updateMany({where:{id:order.id,status:order.status,provider:order.provider},data:{status:"ACCEPTED"}});
  if(changed.count!==1)return res.status(409).json({error:"order_state_changed"});
  await prisma.delivery.upsert({where:{orderId:order.id},create:{orderId:order.id,status:"PENDING"},update:{}});
  res.json({orderId:order.id,status:"ACCEPTED"});
}catch(e){next(e);}});

const dispatchSchema=z.object({carrier:z.string().trim().min(2).max(80),trackingReference:z.string().trim().min(3).max(120)}).strict();
router.post("/seller/orders/:id/dispatch",requireAuth,async(req,res,next)=>{try{
  const input=dispatchSchema.parse(req.body);
  const order=await prisma.order.findFirst({where:{id:String(req.params.id),seller:{userId:req.session.userId},status:"ACCEPTED"},select:{id:true}});
  if(!order)return res.status(404).json({error:"accepted_order_not_found"});
  await prisma.$transaction(async db=>{
    const changed=await db.order.updateMany({where:{id:order.id,status:"ACCEPTED"},data:{status:"IN_FULFILMENT"}});
    if(changed.count!==1)throw new Error("order_state_changed");
    await db.delivery.upsert({where:{orderId:order.id},create:{orderId:order.id,status:"IN_TRANSIT",carrier:input.carrier,trackingReference:input.trackingReference,dispatchAt:new Date()},update:{status:"IN_TRANSIT",carrier:input.carrier,trackingReference:input.trackingReference,dispatchAt:new Date()}});
  });
  res.json({orderId:order.id,status:"IN_FULFILMENT"});
}catch(e){next(e);}});

const deliverySchema=z.object({proofReference:z.string().trim().min(3).max(500)}).strict();
router.post("/seller/orders/:id/mark-delivered",requireAuth,async(req,res,next)=>{try{
  const input=deliverySchema.parse(req.body);
  const order=await prisma.order.findFirst({where:{id:String(req.params.id),seller:{userId:req.session.userId},status:"IN_FULFILMENT"},select:{id:true}});
  if(!order)return res.status(404).json({error:"fulfilment_order_not_found"});
  await prisma.$transaction(async db=>{
    const changed=await db.order.updateMany({where:{id:order.id,status:"IN_FULFILMENT"},data:{status:"DELIVERED",deliveryEvidenceAt:new Date()}});
    if(changed.count!==1)throw new Error("order_state_changed");
    await db.delivery.updateMany({where:{orderId:order.id,status:"IN_TRANSIT"},data:{status:"DELIVERED",deliveredAt:new Date(),proofReference:input.proofReference}});
  });
  res.json({orderId:order.id,status:"DELIVERED",buyerActionRequired:true});
}catch(e){next(e);}});

router.post("/buyer/orders/:id/cancel-pilot",requireAuth,async(req,res,next)=>{try{
  const order=await prisma.order.findFirst({where:{id:String(req.params.id),buyerId:req.session.userId,provider:"PILOT_NO_PAYMENT",status:{in:["PENDING_PAYMENT","ACCEPTED"]}}});
  if(!order)return res.status(409).json({error:"pilot_order_not_cancellable"});
  const orderItems=await prisma.orderItem.findMany({where:{orderId:order.id},select:{listingId:true,quantity:true}});
  await prisma.$transaction(async db=>{
    const changed=await db.order.updateMany({where:{id:order.id,buyerId:req.session.userId,provider:"PILOT_NO_PAYMENT",status:{in:["PENDING_PAYMENT","ACCEPTED"]}},data:{status:"CANCELLED"}});
    if(changed.count!==1)throw new Error("pilot_order_state_changed");
    for(const item of orderItems)await db.listing.update({where:{id:item.listingId},data:{stock:{increment:item.quantity}}});
    await db.auditEvent.create({data:{actorId:req.session.userId,action:"pilot_order_cancelled_by_buyer",targetType:"Order",targetId:order.id,metadata:{noPayment:true}}});
  });
  res.json({orderId:order.id,status:"CANCELLED",message:"Pilot order request cancelled; no payment was taken."});
}catch(e:any){if(e?.message==="pilot_order_state_changed")return res.status(409).json({error:"pilot_order_state_changed"});next(e);}});

// Paid orders may be cancelled before dispatch. The order is closed and stock restored atomically;
 // the provider refund is only requested here and must still be executed/reconciled by operations.
router.post("/buyer/orders/:id/cancel-paid",requireAuth,async(req,res,next)=>{try{
  const order=await prisma.order.findFirst({where:{id:String(req.params.id),buyerId:req.session.userId,provider:{in:["flutterwave","daraja"]},status:{in:["PAID","ACCEPTED"]}},select:{id:true,status:true,subtotalMinor:true}});
  if(!order)return res.status(409).json({error:"paid_order_not_cancellable_before_dispatch"});
  const result=await prisma.$transaction(async db=>{
    const active=await db.refundRequest.count({where:{orderId:order.id,status:{in:["REQUESTED","UNDER_REVIEW","APPROVED","PROCESSING","SUCCEEDED"]}}});
    if(active)throw new Error("refund_already_open");
    const changed=await db.order.updateMany({where:{id:order.id,buyerId:req.session.userId,status:order.status,provider:{in:["flutterwave","daraja"]}},data:{status:"CANCELLED"}});
    if(changed.count!==1)throw new Error("paid_order_state_changed");
    const items=await db.orderItem.findMany({where:{orderId:order.id},select:{listingId:true,quantity:true}});
    for(const item of items)await db.listing.update({where:{id:item.listingId},data:{stock:{increment:item.quantity}}});
    const refund=await db.refundRequest.create({data:{orderId:order.id,requestedById:req.session.userId!,amountMinor:order.subtotalMinor,reason:"Buyer cancelled the order before dispatch. Full provider refund requested."}});
    await db.auditEvent.create({data:{actorId:req.session.userId,action:"paid_order_cancelled_before_dispatch",targetType:"Order",targetId:order.id,metadata:{refundRequestId:refund.id,amountMinor:String(order.subtotalMinor)}}});
    return refund;
  },{isolationLevel:"Serializable"});
  res.json({orderId:order.id,status:"CANCELLED",refundRequestId:result.id,refundStatus:result.status,providerActionRequired:true,message:"Order cancelled before dispatch and stock restored. The refund is requested, not yet paid; operations must process it through the payment provider."});
}catch(e:any){if(e?.message==="refund_already_open")return res.status(409).json({error:"refund_already_open"});if(e?.message==="paid_order_state_changed")return res.status(409).json({error:"paid_order_state_changed"});next(e);}});
 
// Completion is only permitted through the seller's 4-digit delivery-code redemption.
router.post("/buyer/orders/:id/confirm",requireAuth,async(_req,res)=>res.status(410).json({error:"seller_delivery_code_required",message:"The seller must enter the buyer's 4-digit code after delivery."}));

const disputeSchema=z.object({reason:z.string().trim().min(10).max(2000),evidenceJson:z.any().optional()}).strict();
router.post("/buyer/orders/:id/disputes",requireAuth,async(req,res,next)=>{try{
  const input=disputeSchema.parse(req.body);
  const order=await prisma.order.findFirst({where:{id:String(req.params.id),buyerId:req.session.userId,status:{in:["PAID","ACCEPTED","IN_FULFILMENT","DELIVERED"]}},select:{id:true}});
  if(!order)return res.status(404).json({error:"disputable_order_not_found"});
  const dispute=await prisma.$transaction(async db=>{
    const changed=await db.order.updateMany({where:{id:order.id,status:{in:["PAID","ACCEPTED","IN_FULFILMENT","DELIVERED"]}},data:{status:"DISPUTED"}});
    if(changed.count!==1)throw new Error("order_state_changed");
    return db.dispute.create({data:{orderId:order.id,openedById:req.session.userId!,reason:input.reason,evidenceJson:input.evidenceJson}});
  });
  res.status(201).json({id:dispute.id,status:dispute.status});
}catch(e:any){if(e?.message==="order_state_changed")return res.status(409).json({error:"order_state_changed"});if(e?.code==="P2002")return res.status(409).json({error:"dispute_already_open"});next(e);}});

const refundSchema=z.object({amountMinor:z.number().int().positive().max(100000000000),reason:z.string().trim().min(10).max(2000)}).strict();
router.post("/buyer/orders/:id/refunds",requireAuth,async(req,res,next)=>{try{
  const input=refundSchema.parse(req.body);
  const order=await prisma.order.findFirst({where:{id:String(req.params.id),buyerId:req.session.userId,status:{in:["PAID","ACCEPTED","IN_FULFILMENT","DELIVERED","DISPUTED"]}},select:{id:true,subtotalMinor:true,currency:true}});
  if(!order)return res.status(404).json({error:"refundable_order_not_found"});
  const refund=await prisma.$transaction(async db=>{
    const current=await db.order.findFirst({where:{id:order.id,buyerId:req.session.userId,status:{in:["PAID","ACCEPTED","IN_FULFILMENT","DELIVERED","DISPUTED"]}},select:{subtotalMinor:true}});
    if(!current)throw new Error("order_not_refundable");
    const prior=await db.refundRequest.aggregate({where:{orderId:order.id,status:{in:["REQUESTED","UNDER_REVIEW","APPROVED","PROCESSING","SUCCEEDED"]}},_sum:{amountMinor:true}});
    if(BigInt(input.amountMinor)+(prior._sum.amountMinor||0n)>current.subtotalMinor)throw new Error("refund_exceeds_order_total");
    return db.refundRequest.create({data:{orderId:order.id,requestedById:req.session.userId!,amountMinor:BigInt(input.amountMinor),reason:input.reason}});
  },{isolationLevel:"Serializable"});
  res.status(201).json({id:refund.id,status:refund.status,amountMinor:refund.amountMinor.toString(),currency:order.currency});
}catch(e:any){if(e?.message==="order_not_refundable")return res.status(409).json({error:"order_not_refundable"});if(e?.message==="refund_exceeds_order_total")return res.status(400).json({error:"refund_exceeds_order_total"});if(e?.code==="P2034")return res.status(409).json({error:"refund_balance_changed_retry"});next(e);}});

const reviewSchema=z.object({productRating:z.number().int().min(1).max(5),sellerRating:z.number().int().min(1).max(5),deliveryRating:z.number().int().min(1).max(5).optional(),body:z.string().trim().min(10).max(2000)}).strict();
router.post("/buyer/orders/:id/reviews",requireAuth,async(req,res,next)=>{try{
  const input=reviewSchema.parse(req.body);const order=await prisma.order.findFirst({where:{id:String(req.params.id),buyerId:req.session.userId,status:"COMPLETED"},select:{id:true}});if(!order)return res.status(404).json({error:"completed_order_not_found"});
  const review=await prisma.review.create({data:{orderId:order.id,authorId:req.session.userId!,productRating:input.productRating,sellerRating:input.sellerRating,deliveryRating:input.deliveryRating,body:input.body,status:"PENDING"},select:{id:true,status:true}});res.status(201).json(review);
}catch(e){next(e);}});
const complaintSchema=z.object({category:z.enum(["ORDER_DELIVERY","PAYMENT_REFUND","SELLER_LISTING","SAFETY_MISCONDUCT","TECHNICAL","OTHER"]),message:z.string().trim().min(10).max(4000)}).strict();
router.post("/complaints",requireAuth,async(req,res,next)=>{try{const input=complaintSchema.parse(req.body);const now=new Date();const complaint=await prisma.complaint.create({data:{userId:req.session.userId!,category:input.category,message:input.message,firstResponseDueAt:new Date(now.getTime()+24*3600_000),resolutionTargetAt:new Date(now.getTime()+72*3600_000)},select:{id:true,status:true,createdAt:true,firstResponseDueAt:true,resolutionTargetAt:true}});res.status(201).json(complaint);}catch(e){next(e);}});
router.get("/complaints/:id",requireAuth,async(req,res,next)=>{try{const item=await prisma.complaint.findFirst({where:{id:String(req.params.id),userId:req.session.userId},include:{messages:{orderBy:{createdAt:"asc"},select:{id:true,senderId:true,body:true,staffReply:true,createdAt:true}}}});if(!item)return res.status(404).json({error:"complaint_not_found"});res.json({...item,sla:{firstResponse:"24 hours",resolutionTarget:"72 hours",firstResponseOverdue:!item.firstResponseAt&&Date.now()>item.firstResponseDueAt.getTime(),resolutionOverdue:!['RESOLVED','CLOSED'].includes(item.status)&&Date.now()>item.resolutionTargetAt.getTime()}});}catch(e){next(e);}});
router.post("/complaints/:id/messages",requireAuth,async(req,res,next)=>{try{const input=z.object({body:z.string().trim().min(2).max(2000)}).strict().parse(req.body);const complaint=await prisma.complaint.findFirst({where:{id:String(req.params.id),userId:req.session.userId}});if(!complaint)return res.status(404).json({error:"complaint_not_found"});if(["RESOLVED","CLOSED"].includes(complaint.status))return res.status(409).json({error:"complaint_closed"});const message=await prisma.complaintMessage.create({data:{complaintId:complaint.id,senderId:req.session.userId!,body:input.body}});await prisma.complaint.update({where:{id:complaint.id},data:{lastResponseAt:new Date(),status:"IN_PROGRESS"}});res.status(201).json({id:message.id,createdAt:message.createdAt});}catch(e){next(e);}});
router.get("/seller/payouts",requireAuth,async(req,res,next)=>{try{const seller=await prisma.sellerProfile.findUnique({where:{userId:req.session.userId!},select:{id:true}});if(!seller)return res.status(404).json({error:"seller_profile_not_found"});const rows=await prisma.payoutRequest.findMany({where:{sellerId:seller.id},orderBy:{createdAt:"desc"},take:100,select:{id:true,amountMinor:true,currency:true,status:true,createdAt:true,estimatedPayoutAt:true,decisionNote:true,providerReference:true}});res.json({items:rows.map(x=>({...x,amountMinor:x.amountMinor.toString(),estimateOnly:true})),note:"Estimated dates are targets, not guaranteed settlement dates. Provider processing and compliance reviews can change them."});}catch(e){next(e);}});
router.get("/me/orders",requireAuth,async(req,res,next)=>{try{
  const common={items:true,delivery:true,dispute:true,refundRequests:{select:{id:true,amountMinor:true,reason:true,status:true,providerRefundRef:true,createdAt:true,updatedAt:true}},seller:{select:{userId:true}}} as const;
  const [buyer,seller]=await Promise.all([prisma.order.findMany({where:{buyerId:req.session.userId},include:common,take:100,orderBy:{createdAt:"desc"}}),prisma.order.findMany({where:{seller:{userId:req.session.userId}},include:common,take:100,orderBy:{createdAt:"desc"}})]);
  const clean=(o:any)=>({...o,subtotalMinor:o.subtotalMinor.toString(),commissionMinor:o.commissionMinor.toString(),items:o.items.map((i:any)=>({...i,unitPriceMinor:i.unitPriceMinor.toString()})),refundRequests:o.refundRequests.map((r:any)=>({...r,amountMinor:r.amountMinor.toString()}))});
  res.setHeader("Cache-Control","no-store, private");res.json({buyer:buyer.map(clean),seller:seller.map(clean)});
}catch(e){next(e);}});

// Admin/moderator console APIs.
router.get("/admin/overview",admin,isAdmin,async(_req,res,next)=>{try{
  const [pendingSellers,pendingListings,openDisputes,openRefunds,payoutQueue,openRisks,pendingReviews,ordersToday]=await Promise.all([
    prisma.sellerProfile.count({where:{status:"APPLICANT"}}),prisma.listing.count({where:{status:"PENDING_REVIEW"}}),prisma.dispute.count({where:{status:{in:["OPEN","UNDER_REVIEW"]}}}),prisma.refundRequest.count({where:{status:{in:["REQUESTED","UNDER_REVIEW"]}}}),prisma.payoutRequest.count({where:{status:{in:["REQUESTED","UNDER_REVIEW","APPROVED","PROCESSING"]}}}),prisma.riskFlag.count({where:{status:{in:["OPEN","REVIEWING"]}}}),prisma.review.count({where:{status:"PENDING"}}),prisma.order.count({where:{createdAt:{gte:new Date(Date.now()-86400000)}}})
  ]);
  res.json({pendingSellers,pendingListings,openDisputes,openRefunds,payoutQueue,openRisks,pendingReviews,ordersLast24Hours:ordersToday});
}catch(e){next(e);}});
router.get("/admin/queues",admin,isAdmin,async(_req,res,next)=>{try{
  const [sellers,listings,disputes,refunds,payouts,risks,reviews]=await Promise.all([
    prisma.sellerProfile.findMany({where:{status:"APPLICANT"},include:{user:{select:{email:true,displayName:true}}},take:100,orderBy:{createdAt:"asc"}}),
    prisma.listing.findMany({where:{status:"PENDING_REVIEW"},include:{seller:{include:{user:{select:{email:true,displayName:true}}}}},take:100,orderBy:{createdAt:"asc"}}),
    prisma.dispute.findMany({where:{status:{in:["OPEN","UNDER_REVIEW"]}},include:{order:true},take:100,orderBy:{createdAt:"asc"}}),
    prisma.refundRequest.findMany({where:{status:{in:["REQUESTED","UNDER_REVIEW","APPROVED","PROCESSING"]}},include:{order:{select:{id:true,provider:true,providerPaymentRef:true,currency:true,subtotalMinor:true,buyerId:true}}},take:100,orderBy:{createdAt:"asc"}}),
    prisma.payoutRequest.findMany({where:{status:{in:["REQUESTED","UNDER_REVIEW","APPROVED","PROCESSING"]}},include:{seller:{include:{user:{select:{email:true,displayName:true}}}}},take:100,orderBy:{createdAt:"asc"}}),
    prisma.riskFlag.findMany({where:{status:{in:["OPEN","REVIEWING"]}},take:100,orderBy:{createdAt:"asc"}}),
    prisma.review.findMany({where:{status:"PENDING"},include:{order:true,author:{select:{displayName:true,email:true}}},take:100,orderBy:{createdAt:"asc"}})
  ]);
  res.json(jsonSafe({sellers,listings,disputes,refunds,payouts,risks,reviews}));
}catch(e){next(e);}});

const decisionSchema=z.object({decision:z.enum(["approve","reject"]),note:note.optional()}).strict();
router.post("/admin/sellers/:id/review",admin,isAdmin,async(req,res,next)=>{try{
  const input=decisionSchema.parse(req.body);const seller=await prisma.sellerProfile.findUnique({where:{id:String(req.params.id)}});if(!seller)return res.status(404).json({error:"seller_not_found"});
  // A seller-entered provider name/reference is only a claim, not proof of identity.
  // Approval is fail-closed until a trusted verification integration records a
  // provider-verified result. Staff must not promote PENDING evidence to verified.
  const evidence=await prisma.sellerVerification.findMany({where:{sellerId:seller.id,status:"PROVIDER_VERIFIED",providerReference:{not:null}}});
  if(input.decision==="approve"&&!evidence.length)return res.status(409).json({error:"trusted_provider_verification_required"});
  if(input.decision==="approve"&&!input.note)return res.status(400).json({error:"review_note_required"});
  const status=input.decision==="approve"?(seller.kind==="BUSINESS"?"VERIFIED_BUSINESS":"VERIFIED_INDIVIDUAL"):"SUSPENDED";
  await prisma.$transaction(async db=>{await db.sellerProfile.update({where:{id:seller.id},data:{status,verifiedAt:input.decision==="approve"?new Date():null}});await db.sellerVerification.updateMany({where:{sellerId:seller.id,status:"PENDING"},data:{status:input.decision==="approve"?"VERIFIED_BY_STAFF":"REJECTED",reviewerId:req.session.userId,decisionNote:input.note||"" ,reviewedAt:new Date()}});await db.auditEvent.create({data:{actorId:req.session.userId,action:`seller_${input.decision}`,targetType:"SellerProfile",targetId:seller.id,metadata:{note:input.note||""}}});});
  res.json({sellerId:seller.id,status});
}catch(e){next(e);}});
router.post("/admin/listings/:id/review",admin,isAdmin,async(req,res,next)=>{try{
  const input=decisionSchema.parse(req.body);const changed=await prisma.listing.updateMany({where:{id:String(req.params.id),status:"PENDING_REVIEW"},data:{status:input.decision==="approve"?"ACTIVE":"REJECTED"}});if(!changed.count)return res.status(404).json({error:"pending_listing_not_found"});
  await prisma.auditEvent.create({data:{actorId:req.session.userId,action:`listing_${input.decision}`,targetType:"Listing",targetId:String(req.params.id),metadata:{note:input.note||""}}});res.json({listingId:String(req.params.id),status:input.decision==="approve"?"ACTIVE":"REJECTED"});
}catch(e){next(e);}});
router.post("/admin/disputes/:id/resolve",admin,isOwner,async(req,res,next)=>{try{
  const input=z.object({resolution:z.enum(["refund","release","close"]),note}).strict().parse(req.body);const dispute=await prisma.dispute.findUnique({where:{id:String(req.params.id)}});if(!dispute)return res.status(404).json({error:"dispute_not_found"});
  if(input.resolution!=="refund"){const o=await prisma.order.findUnique({where:{id:dispute.orderId},select:{deliveryEvidenceAt:true}});if(!o?.deliveryEvidenceAt)return res.status(409).json({error:"no_delivery_evidence"});const activeRefunds=await prisma.refundRequest.count({where:{orderId:dispute.orderId,status:{in:["REQUESTED","UNDER_REVIEW","APPROVED","PROCESSING"]}}});if(activeRefunds)return res.status(409).json({error:"refund_request_must_be_resolved_first"});}
  const status=input.resolution==="refund"?"RESOLVED_REFUND":input.resolution==="release"?"RESOLVED_RELEASE":"CLOSED";
  await prisma.$transaction(async db=>{const changed=await db.dispute.updateMany({where:{id:dispute.id,status:{in:["OPEN","UNDER_REVIEW"]}},data:{status,resolutionNote:input.note}});if(changed.count!==1)throw new Error("dispute_state_changed");if(input.resolution==="release"||input.resolution==="close"){const orderChanged=await db.order.updateMany({where:{id:dispute.orderId,status:"DISPUTED",deliveryEvidenceAt:{not:null},refundRequests:{none:{status:{in:["REQUESTED","UNDER_REVIEW","APPROVED","PROCESSING"]}}}},data:{status:"COMPLETED"}});if(orderChanged.count!==1)throw new Error("dispute_order_not_releasable");}if(input.resolution==="refund"){const o=await db.order.findUniqueOrThrow({where:{id:dispute.orderId}});const has=await db.refundRequest.count({where:{orderId:o.id,status:{in:["REQUESTED","UNDER_REVIEW","APPROVED","PROCESSING","SUCCEEDED"]}}});if(!has)await db.refundRequest.create({data:{orderId:o.id,requestedById:o.buyerId,amountMinor:o.subtotalMinor,reason:"Dispute decided for the customer.",status:"APPROVED",reviewerId:req.session.userId}});else await db.refundRequest.updateMany({where:{orderId:o.id,status:{in:["REQUESTED","UNDER_REVIEW"]}},data:{status:"APPROVED",reviewerId:req.session.userId}});}await db.auditEvent.create({data:{actorId:req.session.userId,action:"dispute_resolved",targetType:"Dispute",targetId:dispute.id,metadata:{resolution:input.resolution,note:input.note}}});});
  res.json({disputeId:dispute.id,status,notice:input.resolution==="refund"?"Refund decision recorded; order remains disputed until an external provider refund is completed and reconciled.":"Decision recorded. Seller funds still require separate provider settlement reconciliation."});
}catch(e){next(e);}});
router.post("/admin/refunds/:id/decision",admin,isOwner,async(req,res,next)=>{try{
  const input=z.object({decision:z.enum(["approve","reject"]),note}).strict().parse(req.body);const refund=await prisma.refundRequest.findUnique({where:{id:String(req.params.id)}});if(!refund)return res.status(404).json({error:"refund_not_found"});
  const status=input.decision==="approve"?"APPROVED":"REJECTED";const changed=await prisma.refundRequest.updateMany({where:{id:refund.id,status:{in:["REQUESTED","UNDER_REVIEW"]}},data:{status,reviewerId:req.session.userId,decisionNote:input.note}});if(!changed.count)return res.status(409).json({error:"refund_state_changed"});await prisma.auditEvent.create({data:{actorId:req.session.userId,action:`refund_${input.decision}`,targetType:"RefundRequest",targetId:refund.id,metadata:{note:input.note}}});res.json({refundId:refund.id,status,providerActionRequired:input.decision==="approve"});
}catch(e){next(e);}});

// Settlement credit is an explicit reconciliation action, never inferred from checkout success.

router.post("/admin/refunds/:id/provider-submit",admin,isOwner,async(req,res,next)=>{try{
 if(!flutterwaveApiEnabled())return res.status(503).json({error:"flutterwave_refund_api_not_enabled"});
 const refund=await prisma.refundRequest.findUnique({where:{id:String(req.params.id)},include:{order:{include:{payments:{where:{status:"SUCCESSFUL",provider:"flutterwave"},orderBy:{verifiedAt:"desc"},take:1}}}}});
 if(!refund)return res.status(404).json({error:"refund_not_found"});
 if(refund.status!=="APPROVED")return res.status(409).json({error:"refund_must_be_approved_first"});
 if(refund.order.provider!=="flutterwave")return res.status(409).json({error:"refund_provider_not_supported_for_automatic_submission"});
 const payment=refund.order.payments[0];if(!payment?.providerTransactionId||payment.status!=="SUCCESSFUL")return res.status(409).json({error:"verified_flutterwave_payment_required"});
 const prior=await prisma.refundRequest.aggregate({where:{orderId:refund.orderId,id:{not:refund.id},status:{in:["PROCESSING","SUCCEEDED"]}},_sum:{amountMinor:true}});
 if(refund.amountMinor+(prior._sum.amountMinor??0n)>refund.order.subtotalMinor)return res.status(409).json({error:"refund_exceeds_unreturned_order_amount"});
 const claimed=await prisma.refundRequest.updateMany({where:{id:refund.id,status:"APPROVED"},data:{status:"PROCESSING",reviewerId:req.session.userId,decisionNote:"Provider refund submission initiated; final customer receipt awaits provider confirmation."}});
 if(!claimed.count)return res.status(409).json({error:"refund_state_changed"});
 try{
  const result=await initiateFlutterwaveRefund({transactionId:payment.providerTransactionId,amountMinor:refund.amountMinor,refundId:refund.id});
  await prisma.$transaction(async db=>{await db.refundRequest.updateMany({where:{id:refund.id,status:"PROCESSING"},data:{providerRefundId:result.providerRefundId,providerRefundRef:result.providerRefundRef,providerRefundStatus:result.status}});await db.auditEvent.create({data:{actorId:req.session.userId,action:"flutterwave_refund_submitted",targetType:"RefundRequest",targetId:refund.id,metadata:{providerRefundId:result.providerRefundId,providerRefundStatus:result.status}}});});
  return res.status(202).json({refundId:refund.id,status:"PROCESSING",providerRefundId:result.providerRefundId,providerRefundRef:result.providerRefundRef,note:"Provider accepted the refund request. This is not proof the customer has received the money; await a final refund webhook or reconcile in the provider dashboard."});
 }catch(error){
  await prisma.refundRequest.updateMany({where:{id:refund.id,status:"PROCESSING"},data:{providerRefundStatus:"submission-uncertain",decisionNote:"Provider submission outcome was not conclusive. Check the provider dashboard before retrying."}});await prisma.auditEvent.create({data:{actorId:req.session.userId,action:"flutterwave_refund_submission_uncertain",targetType:"RefundRequest",targetId:refund.id,metadata:{note:"Provider response was not conclusive; do not retry until the provider dashboard is checked."}}});
  return res.status(502).json({error:"provider_refund_submission_uncertain",note:"The refund remains PROCESSING to prevent duplicate submissions. Check the provider dashboard before taking further action."});
 }
}catch(e){next(e);}});


router.post("/admin/refunds/:id/provider-reference",admin,isOwner,async(req,res,next)=>{try{
 const input=z.object({providerRefundId:z.string().regex(/^\\d{1,10}$/)}).strict().parse(req.body);
 const id=Number(input.providerRefundId);if(!Number.isSafeInteger(id)||id<1||id>2147483647)return res.status(400).json({error:"provider_refund_id_invalid"});
 const refund=await prisma.refundRequest.findUnique({where:{id:String(req.params.id)},include:{order:{select:{provider:true}}}});if(!refund)return res.status(404).json({error:"refund_not_found"});if(refund.order.provider!=="flutterwave")return res.status(409).json({error:"refund_provider_not_supported"});
 const changed=await prisma.refundRequest.updateMany({where:{id:refund.id,status:"PROCESSING",OR:[{providerRefundId:null},{providerRefundStatus:"manual-reference-recorded"}]},data:{providerRefundId:String(id),providerRefundStatus:"manual-reference-recorded"}});
 if(!changed.count)return res.status(409).json({error:"refund_reference_cannot_be_changed"});
 await prisma.auditEvent.create({data:{actorId:req.session.userId,action:"flutterwave_refund_reference_recorded",targetType:"RefundRequest",targetId:String(req.params.id),metadata:{providerRefundId:String(id)}}});
 res.setHeader("Cache-Control","no-store, private");res.json({recorded:true,providerRefundId:String(id)});
}catch(e){next(e);}});

router.post("/admin/refunds/:id/provider-reconcile",admin,isOwner,async(req,res,next)=>{try{
 if(!flutterwaveApiEnabled())return res.status(503).json({error:"flutterwave_refund_api_not_enabled"});
 const refund=await prisma.refundRequest.findUnique({where:{id:String(req.params.id)}});
 if(!refund)return res.status(404).json({error:"refund_not_found"});
 if(refund.status!=="PROCESSING"||!refund.providerRefundId)return res.status(409).json({error:"provider_refund_not_processing"});
 const data=await fetchFlutterwaveRefund(refund.providerRefundId);
 if(!data||String(data.id)!==refund.providerRefundId)return res.status(502).json({error:"provider_refund_record_mismatch"});
 const value=Number(data.amount_refunded);if(!Number.isFinite(value)||!Number.isSafeInteger(Math.round(value*100))||BigInt(Math.round(value*100))!==refund.amountMinor){await prisma.auditEvent.create({data:{actorId:req.session.userId,action:"flutterwave_refund_amount_mismatch",targetType:"RefundRequest",targetId:refund.id,metadata:{providerRefundStatus:String(data.status||"unknown")}}});return res.status(409).json({error:"provider_refund_amount_mismatch"});}
 const providerStatus=String(data.status||"unknown").toLowerCase();
 const finalSuccess=["completed-bank-transfer","completed-momo","completed-mpgs","completed-offline","completed-preauth"].includes(providerStatus);
 const finalFailure=["failed","cancelled"].includes(providerStatus);
 await prisma.$transaction(async db=>{
  const changed=await db.refundRequest.updateMany({where:{id:refund.id,status:"PROCESSING",providerRefundId:refund.providerRefundId},data:{providerRefundStatus:providerStatus,status:finalSuccess?"SUCCEEDED":finalFailure?"FAILED":"PROCESSING",providerRefundRef:typeof data.flw_ref==="string"?data.flw_ref:refund.providerRefundRef}});
  if(!changed.count)return;
  await db.auditEvent.create({data:{actorId:req.session.userId,action:finalSuccess?"flutterwave_refund_confirmed":finalFailure?"flutterwave_refund_failed":"flutterwave_refund_status_reconciled",targetType:"RefundRequest",targetId:refund.id,metadata:{providerRefundStatus:providerStatus}}});
  if(finalSuccess){const order=await db.order.findUnique({where:{id:refund.orderId},select:{subtotalMinor:true}});const totals=await db.refundRequest.aggregate({where:{orderId:refund.orderId,status:"SUCCEEDED"},_sum:{amountMinor:true}});if(order&&(totals._sum.amountMinor??0n)>=order.subtotalMinor)await db.order.updateMany({where:{id:refund.orderId,status:{not:"REFUNDED"}},data:{status:"REFUNDED"}});}
 });
 res.setHeader("Cache-Control","no-store, private");res.json({refundId:refund.id,status:finalSuccess?"SUCCEEDED":finalFailure?"FAILED":"PROCESSING",providerRefundStatus:providerStatus,note:finalSuccess?"Provider confirms refund payment completed.": "Provider has not confirmed final payment to the customer."});
}catch(e){next(e);}});

router.get("/admin/provider/settlements",admin,isOwner,async(req,res,next)=>{try{
 if(!flutterwaveApiEnabled())return res.status(503).json({error:"flutterwave_settlement_api_not_enabled"});
 const query=z.object({from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),page:z.coerce.number().int().min(1).max(100).default(1)}).strict().parse(req.query);
 const from=new Date(`${query.from}T00:00:00.000Z`),to=new Date(`${query.to}T23:59:59.999Z`);
 if(!Number.isFinite(from.getTime())||!Number.isFinite(to.getTime())||from>to||to.getTime()-from.getTime()>90*864e5)return res.status(400).json({error:"settlement_date_range_invalid"});
 const result=await listFlutterwaveSettlements(query.from,query.to,query.page);
 const rows=Array.isArray(result?.data)?result.data:[];
 res.setHeader("Cache-Control","no-store, private");
 res.json({provider:"flutterwave",page:query.page,settlements:rows.map((x:any)=>({id:String(x.id),status:x.status,currency:x.currency,grossAmount:x.gross_amount,netAmount:x.net_amount,appFee:x.app_fee,merchantFee:x.merchant_fee,refunds:x.refund,chargebacks:x.chargeback,transactionCount:x.transaction_count,transactionDate:x.transaction_date,processedDate:x.processed_date,disbursementReference:x.disburse_ref,destination:x.destination})),pageInfo:result?.meta?.page_info??null,note:"Read-only provider settlement data. Seller payouts are not initiated by this endpoint."});
}catch(e){next(e);}});

router.post("/admin/orders/:id/reconcile-settlement",admin,isOwner,async(req,res,next)=>{try{
  const input=z.object({providerSettlementReference:z.string().trim().min(5).max(150)}).strict().parse(req.body);
  const order=await prisma.order.findUnique({where:{id:String(req.params.id)},include:{seller:true}});if(!order||order.status!=="COMPLETED")return res.status(409).json({error:"completed_order_required"});
  const existing=await prisma.sellerLedgerEntry.findFirst({where:{orderId:order.id,kind:"SALE_CREDIT"}});if(existing)return res.status(409).json({error:"settlement_already_reconciled"});
  const refunds=await prisma.refundRequest.count({where:{orderId:order.id,status:{in:["REQUESTED","UNDER_REVIEW","APPROVED","PROCESSING"]}}});if(refunds)return res.status(409).json({error:"refund_open_or_approved"});
  const returned=(await prisma.refundRequest.aggregate({where:{orderId:order.id,status:"SUCCEEDED"},_sum:{amountMinor:true}}))._sum.amountMinor??0n;
  const kept=BigInt(order.subtotalMinor)-BigInt(returned);const fee=(kept*BigInt(order.commissionBps)+5000n)/10000n;
  const sellerNet=kept-fee;if(sellerNet<0n)return res.status(409).json({error:"invalid_seller_net"});
  await prisma.$transaction(async db=>{await db.sellerLedgerEntry.create({data:{sellerId:order.sellerId,orderId:order.id,amountMinor:sellerNet,currency:order.currency,kind:"SALE_CREDIT",availableAt:new Date()}});await db.auditEvent.create({data:{actorId:req.session.userId,action:"settlement_reconciled",targetType:"Order",targetId:order.id,metadata:{providerSettlementReference:input.providerSettlementReference}}});});
  res.status(201).json({orderId:order.id,sellerNetMinor:sellerNet.toString(),currency:order.currency,commissionMinor:fee.toString()});
}catch(e){next(e);}});

router.get("/seller/balance",requireAuth,async(req,res,next)=>{try{
  const seller=await prisma.sellerProfile.findUnique({where:{userId:req.session.userId!}});if(!seller)return res.status(404).json({error:"seller_profile_not_found"});
  const entries=await prisma.sellerLedgerEntry.findMany({where:{sellerId:seller.id},select:{amountMinor:true,currency:true,kind:true}});const totals=new Map<string,bigint>();for(const e of entries)totals.set(e.currency,(totals.get(e.currency)||0n)+(e.kind==="PAYOUT_DEBIT"?-e.amountMinor:e.amountMinor));
  res.json({balances:[...totals.entries()].map(([currency,amountMinor])=>({currency,amountMinor:amountMinor.toString()})),note:"Only reconciled provider settlements are included. This is an internal ledger, not a bank or wallet balance."});
}catch(e){next(e);}});
const payoutSchema=z.object({amountMinor:z.number().int().positive().max(100000000000),currency:z.string().regex(/^[A-Z]{3}$/),destinationToken:z.string().trim().min(8).max(300)}).strict();
router.post("/seller/payouts",requireAuth,async(req,res,next)=>{try{
  const input=payoutSchema.parse(req.body);const seller=await prisma.sellerProfile.findUnique({where:{userId:req.session.userId!}});if(!seller||!["VERIFIED_INDIVIDUAL","VERIFIED_BUSINESS","TRUSTED"].includes(seller.status))return res.status(403).json({error:"verified_seller_required"});
  const payout=await prisma.$transaction(async db=>{
    const entries=await db.sellerLedgerEntry.findMany({where:{sellerId:seller.id,currency:input.currency},select:{amountMinor:true,kind:true}});
    const balance=entries.reduce((sum,e)=>sum+(e.kind==="PAYOUT_DEBIT"?-e.amountMinor:e.amountMinor),0n);
    const pending=await db.payoutRequest.aggregate({where:{sellerId:seller.id,currency:input.currency,status:{in:["REQUESTED","UNDER_REVIEW","APPROVED","PROCESSING"]}},_sum:{amountMinor:true}});
    const available=balance-(pending._sum.amountMinor||0n);
    if(BigInt(input.amountMinor)>available)throw new Error("insufficient_available_balance");
    const estimate=new Date();const configuredDays=Number.parseInt(process.env.PAYOUT_ESTIMATE_BUSINESS_DAYS||"3",10);let remaining=Math.min(10,Math.max(1,Number.isFinite(configuredDays)?configuredDays:3));while(remaining>0){estimate.setDate(estimate.getDate()+1);if(estimate.getDay()!==0&&estimate.getDay()!==6)remaining--;}return db.payoutRequest.create({data:{sellerId:seller.id,amountMinor:BigInt(input.amountMinor),currency:input.currency,destinationToken:input.destinationToken,estimatedPayoutAt:estimate}});
  },{isolationLevel:"Serializable"});
  res.status(201).json({id:payout.id,status:payout.status,amountMinor:payout.amountMinor.toString(),estimatedPayoutAt:payout.estimatedPayoutAt,estimateOnly:true,message:"Estimated payout date only. Actual payment depends on review, provider processing and banking schedules; no money has been sent."});
}catch(e:any){if(e?.message==="insufficient_available_balance")return res.status(400).json({error:"insufficient_available_balance"});if(e?.code==="P2034")return res.status(409).json({error:"balance_changed_retry"});next(e);}});
router.post("/admin/payouts/:id/decision",admin,isOwner,async(req,res,next)=>{try{
  const input=z.object({decision:z.enum(["approve","reject","mark_paid","mark_failed"]),note,providerReference:z.string().trim().min(5).max(150).optional()}).strict().parse(req.body);const payout=await prisma.payoutRequest.findUnique({where:{id:String(req.params.id)}});if(!payout)return res.status(404).json({error:"payout_not_found"});
  if(input.decision==="mark_paid"&&!input.providerReference)return res.status(400).json({error:"provider_reference_required"});
  const status=input.decision==="approve"?"APPROVED":input.decision==="reject"?"REJECTED":input.decision==="mark_paid"?"PAID":"FAILED";
  await prisma.$transaction(async db=>{
    const allowed=input.decision==="mark_paid"?["APPROVED","PROCESSING"]:input.decision==="approve"?["REQUESTED","UNDER_REVIEW"]:input.decision==="reject"?["REQUESTED","UNDER_REVIEW","APPROVED"]:["APPROVED","PROCESSING"];
    const changed=await db.payoutRequest.updateMany({where:{id:payout.id,status:{in:allowed as any}},data:{status,reviewerId:req.session.userId,decisionNote:input.note,providerReference:input.providerReference}});
    if(changed.count!==1)throw new Error("payout_state_changed");
    if(status==="PAID")await db.sellerLedgerEntry.create({data:{sellerId:payout.sellerId,amountMinor:payout.amountMinor,currency:payout.currency,kind:"PAYOUT_DEBIT"}});
    await db.auditEvent.create({data:{actorId:req.session.userId,action:`payout_${input.decision}`,targetType:"PayoutRequest",targetId:payout.id,metadata:{note:input.note,providerReference:input.providerReference||null}}});
  });
  res.json({payoutId:payout.id,status,providerTransferRequired:input.decision==="approve"});
}catch(e:any){if(e?.message==="payout_state_changed")return res.status(409).json({error:"payout_state_changed"});next(e);}});

router.post("/admin/reviews/:id/moderate",admin,isAdmin,async(req,res,next)=>{try{
  const input=z.object({decision:z.enum(["publish","reject","remove"]),note}).strict().parse(req.body);const status=input.decision==="publish"?"PUBLISHED":input.decision==="reject"?"REJECTED":"REMOVED";const changed=await prisma.review.updateMany({where:{id:String(req.params.id),status:{in:["PENDING","PUBLISHED"]}},data:{status}});if(!changed.count)return res.status(404).json({error:"review_not_found"});await prisma.auditEvent.create({data:{actorId:req.session.userId,action:`review_${input.decision}`,targetType:"Review",targetId:String(req.params.id),metadata:{note:input.note}}});res.json({reviewId:String(req.params.id),status});
}catch(e){next(e);}});
router.post("/admin/risks",admin,isAdmin,async(req,res,next)=>{try{
  const input=z.object({userId:z.string().optional(),sellerId:z.string().optional(),orderId:z.string().optional(),category:z.string().trim().min(2).max(80),severity:z.enum(["LOW","MEDIUM","HIGH","CRITICAL"]),details:z.string().trim().min(10).max(2000)}).strict().parse(req.body);const risk=await prisma.riskFlag.create({data:input});res.status(201).json({id:risk.id,status:risk.status});
}catch(e){next(e);}});
router.post("/admin/risks/:id/resolve",admin,isAdmin,async(req,res,next)=>{try{
  const input=z.object({status:z.enum(["CLEARED","ACTIONED"]),note}).strict().parse(req.body);const risk=await prisma.riskFlag.update({where:{id:String(req.params.id)},data:{status:input.status,reviewerId:req.session.userId,resolutionNote:input.note}});await prisma.auditEvent.create({data:{actorId:req.session.userId,action:"risk_reviewed",targetType:"RiskFlag",targetId:risk.id,metadata:{status:input.status,note:input.note}}});res.json({id:risk.id,status:risk.status});
}catch(e){next(e);}});

export default router;
