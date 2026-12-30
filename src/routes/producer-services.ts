import { Router } from "express";
import type { FreightStatus, InspectionStatus } from "@prisma/client";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { prisma } from "../db";
import { requireAuth, requireRole } from "../security/auth";

const router = Router();
const admin = [requireAuth, requireRole("ADMIN", "MODERATOR")];
const safeEqual = (a: string, b: string) => { const aa=Buffer.from(a); const bb=Buffer.from(b); return aa.length===bb.length && timingSafeEqual(aa,bb); };
const phoneE164 = (value: string) => value.startsWith("+") ? value : `+${value}`;
const templateMessage = (template: string, payload: any) => {
 const p = payload || {};
 switch(template) {
  case "RFQ_RECEIVED": return `ONE MARKET: New supplier request for ${String(p.listingTitle||"your product").slice(0,80)}. Quantity: ${p.quantity||"see account"}. Sign in or use USSD to respond.`;
  case "QUOTE_REMINDER": return `ONE MARKET: Reminder to respond to a buyer quotation request. Sign in to your seller account.`;
  case "INSPECTION_UPDATE": return `ONE MARKET: Your quality inspection status has been updated. Sign in to view details.`;
  case "FREIGHT_UPDATE": return `ONE MARKET: Your freight request has an update. Sign in to view details.`;
  case "SUPPLY_CONFIRMATION": return `ONE MARKET: A supplier has updated availability for ${String(p.listingTitle||"a listing").slice(0,80)}.`;
  default: return "ONE MARKET: You have an account update. Sign in to view details.";
 }
};
async function sendProviderNotification(channel: string, to: string, message: string, template: string) {
 if(channel === "SMS") {
  if(process.env.SMS_PROVIDER !== "africas_talking" || !process.env.AT_USERNAME || !process.env.AT_API_KEY) throw new Error("sms_provider_not_configured");
  const body = new URLSearchParams({username:process.env.AT_USERNAME,to:phoneE164(to),message});
  if(process.env.AT_SENDER_ID) body.set("from",process.env.AT_SENDER_ID);
  const response = await fetch(process.env.AT_SMS_URL || "https://api.africastalking.com/version1/messaging",{method:"POST",headers:{apiKey:process.env.AT_API_KEY,Accept:"application/json","Content-Type":"application/x-www-form-urlencoded"},body,signal:AbortSignal.timeout(15000)});
  const text = await response.text(); if(!response.ok) throw new Error(`sms_provider_http_${response.status}`);
  let data:any; try{data=JSON.parse(text)}catch{throw new Error("sms_provider_invalid_response")};
  const recipient = data?.SMSMessageData?.Recipients?.[0];
  if(!recipient || !["Success","Queued"].includes(String(recipient.status))) throw new Error("sms_provider_rejected_message");
  return String(recipient.messageId||recipient.status);
 }
 if(channel === "WHATSAPP") {
  if(process.env.WHATSAPP_PROVIDER === "meta_cloud") {
   const token=process.env.WHATSAPP_API_TOKEN||"";
   const phoneNumberId=process.env.WHATSAPP_PHONE_NUMBER_ID||"";
   const version=process.env.WHATSAPP_GRAPH_API_VERSION||"";
   if(!token||!/^\d+$/.test(phoneNumberId)||!/^v\d+\.\d+$/.test(version)) throw new Error("whatsapp_meta_cloud_not_configured");
   let templateMap:any={};
   try{templateMap=JSON.parse(process.env.WHATSAPP_TEMPLATE_MAP||"{}")}catch{throw new Error("whatsapp_template_map_invalid")};
   const approvedTemplate=String(templateMap[template]||"");
   const language=process.env.WHATSAPP_TEMPLATE_LANGUAGE||"";
   if(!/^[a-z0-9_]{2,512}$/.test(approvedTemplate)) throw new Error("whatsapp_approved_template_missing");
   if(!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(language)) throw new Error("whatsapp_template_language_required");
   const response=await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`,{
    method:"POST",
    headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
    body:JSON.stringify({messaging_product:"whatsapp",recipient_type:"individual",to:phoneE164(to).replace("+",""),type:"template",template:{name:approvedTemplate,language:{code:language},components:[{type:"body",parameters:[{type:"text",text:message.slice(0,1024)}]}]}}),
    signal:AbortSignal.timeout(15000)
   });
   const text=await response.text(); if(!response.ok) throw new Error(`whatsapp_meta_http_${response.status}`);
   let data:any={}; try{data=JSON.parse(text)}catch{throw new Error("whatsapp_meta_invalid_response")};
   const messageId=data?.messages?.[0]?.id;
   if(!messageId) throw new Error("whatsapp_meta_message_not_accepted");
   return String(messageId);
  }
  if(process.env.WHATSAPP_PROVIDER !== "http" || !process.env.WHATSAPP_API_URL || !process.env.WHATSAPP_API_TOKEN) throw new Error("whatsapp_provider_not_configured");
  const response = await fetch(process.env.WHATSAPP_API_URL,{method:"POST",headers:{Authorization:`Bearer ${process.env.WHATSAPP_API_TOKEN}`,"Content-Type":"application/json"},body:JSON.stringify({to:phoneE164(to),message,template}),signal:AbortSignal.timeout(15000)});
  const text=await response.text(); if(!response.ok) throw new Error(`whatsapp_provider_http_${response.status}`);
  let data:any={}; try{data=JSON.parse(text)}catch{}; return String(data.messageId||data.id||"accepted");
 }
 throw new Error("unsupported_notification_channel");
}

export async function dispatchQueuedNotifications(limit=25) {
 // Recover claims abandoned by a process restart after ten minutes.
 await prisma.notificationOutbox.updateMany({where:{status:"PROCESSING",updatedAt:{lt:new Date(Date.now()-10*60*1000)}},data:{status:"QUEUED",nextAttemptAt:new Date()}});
 const queued=await prisma.notificationOutbox.findMany({where:{status:"QUEUED",OR:[{nextAttemptAt:null},{nextAttemptAt:{lte:new Date()}}]},orderBy:{createdAt:"asc"},take:Math.min(100,Math.max(1,limit))});
 let sent=0,failed=0,claimed=0;
 for(const item of queued){
  const claim=await prisma.notificationOutbox.updateMany({where:{id:item.id,status:"QUEUED"},data:{status:"PROCESSING"}});if(!claim.count)continue;claimed++;
  try{if(!item.recipientPhone)throw new Error("missing_recipient");const ref=await sendProviderNotification(item.channel,item.recipientPhone,templateMessage(item.template,item.payload),item.template);await prisma.notificationOutbox.update({where:{id:item.id},data:{status:"SENT",providerReference:ref,sentAt:new Date(),attempts:{increment:1},failureReason:null,nextAttemptAt:null}});sent++;}
  catch(err:any){const attempts=item.attempts+1;await prisma.notificationOutbox.update({where:{id:item.id},data:{status:attempts>=5?"FAILED":"QUEUED",attempts,failureReason:String(err?.message||"delivery_failed").slice(0,180),nextAttemptAt:attempts>=5?null:new Date(Date.now()+Math.min(60,2**attempts)*60*1000)}});failed++;}
 }
 return {processed:claimed,sent,failed};
}
export async function expireSupplyReservationsBatch(limit=200) {
 const expired=await prisma.supplyReservation.findMany({where:{status:"ACTIVE",expiresAt:{lte:new Date()}},take:Math.min(500,Math.max(1,limit))});let released=0;
 for(const item of expired){const changed=await prisma.$transaction(async tx=>{const done=await tx.supplyReservation.updateMany({where:{id:item.id,status:"ACTIVE",expiresAt:{lte:new Date()}},data:{status:"EXPIRED"}});if(done.count)await tx.listing.update({where:{id:item.listingId},data:{stock:{increment:item.quantity}}});return done.count;});if(changed)released++;}
 return {released};
}


// Operational partner registry. Partner credentials are displayed once at creation and stored only as hashes.
const owner = [requireAuth, requireRole("ADMIN")];
const partnerHash = (token:string) => createHash("sha256").update(token).digest("hex");
const partnerTokenMatches = (candidate:string, expected:string) => safeEqual(partnerHash(candidate), expected);
router.get("/admin/partners", ...owner, async (_req,res,next) => { try {
 const items=await prisma.operationalPartner.findMany({orderBy:{createdAt:"desc"},select:{id:true,name:true,kind:true,status:true,contactName:true,contactEmail:true,contactPhone:true,serviceRegions:true,supportsColdChain:true,legalEntityVerifiedAt:true,regulatoryEvidenceVerifiedAt:true,insuranceVerifiedAt:true,slaApprovedAt:true,dataProcessingApprovedAt:true,pilotPassedAt:true,createdAt:true}});
 res.json({items});
} catch(e){next(e);} });
router.post("/admin/partners", ...owner, async(req,res,next) => { try {
 const input=z.object({name:z.string().trim().min(2).max(160),kind:z.enum(["CARRIER","INSPECTOR"]),contactName:z.string().trim().max(120).optional(),contactEmail:z.string().email().max(254).optional(),contactPhone:z.string().regex(/^\\+?[1-9][0-9]{7,14}$/).optional(),serviceRegions:z.array(z.string().trim().min(2).max(80)).max(50).default([]),supportsColdChain:z.boolean().default(false)}).strict().parse(req.body);
 const token=randomBytes(32).toString("base64url");
 const partner=await prisma.operationalPartner.create({data:{...input,credentialHash:partnerHash(token)},select:{id:true,name:true,kind:true,status:true}});
 await prisma.auditEvent.create({data:{actorId:req.session.userId,action:"operational_partner_created",targetType:"OperationalPartner",targetId:partner.id,metadata:{kind:partner.kind}}});
 res.status(201).json({partner,callbackToken:token,warning:"Copy this token now. It cannot be retrieved later; store it in the partner's secret manager."});
} catch(e){next(e);} });
router.patch("/admin/partners/:id/verification", ...owner, async(req,res,next) => { try {
 const input=z.object({legalEntityVerified:z.boolean(),regulatoryEvidenceVerified:z.boolean(),insuranceVerified:z.boolean(),slaApproved:z.boolean(),dataProcessingApproved:z.boolean(),pilotPassed:z.boolean()}).strict().parse(req.body);
 const now=new Date();
 const updated=await prisma.operationalPartner.update({where:{id:String(req.params.id)},data:{
  legalEntityVerifiedAt:input.legalEntityVerified?now:null,
  regulatoryEvidenceVerifiedAt:input.regulatoryEvidenceVerified?now:null,
  insuranceVerifiedAt:input.insuranceVerified?now:null,
  slaApprovedAt:input.slaApproved?now:null,
  dataProcessingApprovedAt:input.dataProcessingApproved?now:null,
  pilotPassedAt:input.pilotPassed?now:null
 },select:{id:true,legalEntityVerifiedAt:true,regulatoryEvidenceVerifiedAt:true,insuranceVerifiedAt:true,slaApprovedAt:true,dataProcessingApprovedAt:true,pilotPassedAt:true}});
 await prisma.auditEvent.create({data:{actorId:req.session.userId,action:"operational_partner_due_diligence_recorded",targetType:"OperationalPartner",targetId:updated.id,metadata:input}});
 res.json(updated);
} catch(e){next(e);} });
router.patch("/admin/partners/:id/status", ...owner, async(req,res,next) => { try {
 const input=z.object({status:z.enum(["PENDING","ACTIVE","SUSPENDED"])}).strict().parse(req.body);
 if(input.status==="ACTIVE"){
  const partner=await prisma.operationalPartner.findUnique({where:{id:String(req.params.id)},select:{legalEntityVerifiedAt:true,regulatoryEvidenceVerifiedAt:true,insuranceVerifiedAt:true,slaApprovedAt:true,dataProcessingApprovedAt:true,pilotPassedAt:true}});
  if(!partner)return res.status(404).json({error:"operational_partner_not_found"});
  const missing=Object.entries(partner).filter(([,value])=>!value).map(([key])=>key);
  if(missing.length)return res.status(409).json({error:"partner_due_diligence_incomplete",missing});
 }
 const updated=await prisma.operationalPartner.update({where:{id:String(req.params.id)},data:{status:input.status},select:{id:true,status:true}});
 await prisma.auditEvent.create({data:{actorId:req.session.userId,action:"operational_partner_status_changed",targetType:"OperationalPartner",targetId:updated.id,metadata:{status:updated.status}}});
 res.json(updated);
} catch(e){next(e);} });
router.post("/admin/freight/:id/assign-partner", ...owner, async(req,res,next) => { try {
 const input=z.object({partnerId:z.string().min(1).max(100),partnerReference:z.string().trim().max(160).optional()}).strict().parse(req.body);
 const partner=await prisma.operationalPartner.findFirst({where:{id:input.partnerId,kind:"CARRIER",status:"ACTIVE"},select:{id:true,supportsColdChain:true}});
 const request=await prisma.freightRequest.findUnique({where:{id:String(req.params.id)},select:{id:true,requiresColdChain:true,status:true}});
 if(!partner||!request)return res.status(404).json({error:"active_carrier_or_freight_request_not_found"});
 if(request.requiresColdChain&&!partner.supportsColdChain)return res.status(409).json({error:"carrier_cold_chain_capability_not_verified"});
 const updated=await prisma.freightRequest.update({where:{id:request.id},data:{partnerId:partner.id,partnerReference:input.partnerReference}});
 await prisma.auditEvent.create({data:{actorId:req.session.userId,action:"freight_partner_assigned",targetType:"FreightRequest",targetId:updated.id,metadata:{partnerId:partner.id}}});
 res.json({id:updated.id,status:updated.status,partnerId:partner.id,note:"Partner assigned for response. Booking is not confirmed until the carrier sends an authenticated BOOKED callback."});
} catch(e){next(e);} });
router.post("/admin/inspections/:id/assign-partner", ...owner, async(req,res,next) => { try {
 const input=z.object({partnerId:z.string().min(1).max(100),partnerReference:z.string().trim().max(160).optional()}).strict().parse(req.body);
 const partner=await prisma.operationalPartner.findFirst({where:{id:input.partnerId,kind:"INSPECTOR",status:"ACTIVE"},select:{id:true}});
 if(!partner)return res.status(404).json({error:"active_inspection_partner_not_found"});
 const updated=await prisma.qualityInspection.update({where:{id:String(req.params.id)},data:{partnerId:partner.id,partnerReference:input.partnerReference}});
 await prisma.auditEvent.create({data:{actorId:req.session.userId,action:"inspection_partner_assigned",targetType:"QualityInspection",targetId:updated.id,metadata:{partnerId:partner.id}}});
 res.json({id:updated.id,status:updated.status,partnerId:partner.id,note:"Inspector assigned for response. No inspection is booked or completed until an authenticated partner callback confirms it."});
} catch(e){next(e);} });

// Partner callbacks use a one-time-issued bearer token, hashed at rest. They can update only jobs assigned to that partner.
router.post("/partners/callback", async(req,res,next) => { try {
 const partnerId=String(req.get("x-one-market-partner-id")||"");
 const supplied=String(req.get("x-one-market-partner-token")||"");
 if(!partnerId||!supplied)return res.status(401).json({error:"partner_authentication_required"});
 const partner=await prisma.operationalPartner.findFirst({where:{id:partnerId,status:"ACTIVE"},select:{id:true,kind:true,credentialHash:true}});
 if(!partner?.credentialHash||!partnerTokenMatches(supplied,partner.credentialHash))return res.status(401).json({error:"partner_authentication_failed"});
 const input=z.object({kind:z.enum(["CARRIER","INSPECTOR"]),requestId:z.string().min(1).max(100),status:z.string().min(2).max(30),partnerReference:z.string().trim().max(160).optional(),carrierName:z.string().trim().max(120).optional(),vehicleType:z.string().trim().max(100).optional(),quotedCostMinor:z.number().int().nonnegative().max(100000000000).optional(),trackingReference:z.string().trim().max(150).optional(),proofReference:z.string().trim().max(500).optional(),inspectorName:z.string().trim().max(120).optional(),inspectorOrganization:z.string().trim().max(160).optional(),findings:z.string().trim().min(10).max(4000).optional(),reportReference:z.string().trim().max(500).optional(),scheduledAt:z.string().datetime().optional()}).strict().parse(req.body);
 if(input.kind!==partner.kind)return res.status(403).json({error:"partner_kind_mismatch"});
 if(partner.kind==="CARRIER"){
  const status=z.enum(["QUOTED","BOOKED","IN_TRANSIT","DELIVERED","CANCELLED","FAILED"]).parse(input.status);
  if(["BOOKED","IN_TRANSIT","DELIVERED"].includes(status)&&!input.trackingReference&&!input.partnerReference)return res.status(400).json({error:"carrier_reference_required"});
  const carrierTransitions:Record<string,FreightStatus[]>={QUOTED:["REQUESTED"],BOOKED:["REQUESTED","QUOTED"],IN_TRANSIT:["BOOKED"],DELIVERED:["IN_TRANSIT"],CANCELLED:["REQUESTED","QUOTED","BOOKED","IN_TRANSIT"],FAILED:["REQUESTED","QUOTED","BOOKED","IN_TRANSIT"]};
  const updated=await prisma.freightRequest.updateMany({where:{id:input.requestId,partnerId:partner.id,status:{in:carrierTransitions[status]}},data:{status,carrierName:input.carrierName,vehicleType:input.vehicleType,quotedCostMinor:input.quotedCostMinor===undefined?undefined:BigInt(input.quotedCostMinor),trackingReference:input.trackingReference,proofReference:input.proofReference,partnerReference:input.partnerReference}});
  if(!updated.count)return res.status(409).json({error:"freight_status_transition_not_allowed_or_job_not_assigned"});
  return res.json({updated:true,status});
 }
 const status=z.enum(["ACCEPTED","SCHEDULED","IN_PROGRESS","PASSED","FAILED","CANCELLED"]).parse(input.status);
 if(["PASSED","FAILED"].includes(status)&&(!input.findings||!input.reportReference))return res.status(400).json({error:"inspection_findings_and_report_required"});
 const inspectionTransitions:Record<string,InspectionStatus[]>={ACCEPTED:["REQUESTED"],SCHEDULED:["ACCEPTED"],IN_PROGRESS:["ACCEPTED","SCHEDULED"],PASSED:["IN_PROGRESS"],FAILED:["IN_PROGRESS"],CANCELLED:["REQUESTED","ACCEPTED","SCHEDULED"]};
 const updated=await prisma.qualityInspection.updateMany({where:{id:input.requestId,partnerId:partner.id,status:{in:inspectionTransitions[status]}},data:{status,inspectorName:input.inspectorName,inspectorOrganization:input.inspectorOrganization,scheduledAt:input.scheduledAt?new Date(input.scheduledAt):undefined,findings:input.findings,reportReference:input.reportReference,completedAt:["PASSED","FAILED"].includes(status)?new Date():undefined,partnerReference:input.partnerReference}});
 if(!updated.count)return res.status(409).json({error:"inspection_status_transition_not_allowed_or_job_not_assigned"});
 return res.json({updated:true,status});
} catch(e){next(e);} });

// Independent inspection is requested and tracked here; an inspector must separately accept and perform it.
const inspectionSchema=z.object({listingId:z.string().min(1).max(100),orderId:z.string().min(1).max(100).optional(),inspectionLocation:z.string().trim().min(3).max(250),scope:z.string().trim().min(10).max(2000),gradeClaimed:z.string().trim().max(120).optional()}).strict();
router.post("/inspections",requireAuth,async(req,res,next)=>{try{
 const input=inspectionSchema.parse(req.body);const listing=await prisma.listing.findFirst({where:{id:input.listingId,status:"ACTIVE"},select:{id:true,sellerId:true}});if(!listing)return res.status(404).json({error:"active_listing_not_found"});
 if(input.orderId){const order=await prisma.order.findFirst({where:{id:input.orderId,buyerId:req.session.userId!,sellerId:listing.sellerId},select:{id:true}});if(!order)return res.status(404).json({error:"related_order_not_found"});}
 const record=await prisma.qualityInspection.create({data:{listingId:listing.id,orderId:input.orderId,buyerId:req.session.userId!,sellerId:listing.sellerId,inspectionLocation:input.inspectionLocation,scope:input.scope,gradeClaimed:input.gradeClaimed}});
 res.status(201).json({id:record.id,status:record.status,note:"Inspection request recorded. An independent inspector has not yet been appointed or booked."});
}catch(e){next(e);}});
router.get("/inspections/mine",requireAuth,async(req,res,next)=>{try{const seller=await prisma.sellerProfile.findUnique({where:{userId:req.session.userId!},select:{id:true}});const items=await prisma.qualityInspection.findMany({where:{OR:[{buyerId:req.session.userId!},...(seller?[{sellerId:seller.id}]:[])]},orderBy:{createdAt:"desc"},take:100});res.json({items});}catch(e){next(e);}});
router.post("/admin/inspections/:id/assign",...admin,async(req,res,next)=>{try{const input=z.object({inspectorName:z.string().trim().min(2).max(120),inspectorOrganization:z.string().trim().min(2).max(160),scheduledAt:z.string().datetime()}).strict().parse(req.body);const r=await prisma.qualityInspection.update({where:{id:String(req.params.id)},data:{inspectorName:input.inspectorName,inspectorOrganization:input.inspectorOrganization,scheduledAt:new Date(input.scheduledAt),status:"SCHEDULED"}});await prisma.auditEvent.create({data:{actorId:req.session.userId,action:"inspection_assigned",targetType:"QualityInspection",targetId:r.id}});res.json({id:r.id,status:r.status});}catch(e){next(e);}});
router.post("/admin/inspections/:id/result",...admin,async(req,res,next)=>{try{const input=z.object({result:z.enum(["PASSED","FAILED"]),findings:z.string().trim().min(10).max(4000),reportReference:z.string().trim().min(3).max(500)}).strict().parse(req.body);const r=await prisma.qualityInspection.update({where:{id:String(req.params.id)},data:{status:input.result,findings:input.findings,reportReference:input.reportReference,completedAt:new Date()}});await prisma.auditEvent.create({data:{actorId:req.session.userId,action:"inspection_result_recorded",targetType:"QualityInspection",targetId:r.id,metadata:{result:input.result}}});res.json({id:r.id,status:r.status});}catch(e){next(e);}});

// Freight is a booking request until a carrier accepts it and a booking reference is recorded.
const freightSchema=z.object({inquiryId:z.string().min(1).max(100).optional(),listingId:z.string().min(1).max(100).optional(),pickupLocation:z.string().trim().min(3).max(250),deliveryLocation:z.string().trim().min(3).max(250),cargoDescription:z.string().trim().min(5).max(1000),quantity:z.number().int().positive().max(1000000),requiresColdChain:z.boolean().default(false),temperatureMinC:z.number().min(-80).max(30).optional(),temperatureMaxC:z.number().min(-80).max(30).optional(),requestedPickupAt:z.string().datetime().optional()}).strict();
router.post("/freight/requests",requireAuth,async(req,res,next)=>{try{const input=freightSchema.parse(req.body);let sellerId:string|undefined;if(input.inquiryId){const inquiry=await prisma.supplierInquiry.findFirst({where:{id:input.inquiryId,buyerId:req.session.userId!},select:{sellerId:true}});if(!inquiry)return res.status(404).json({error:"buyer_inquiry_not_found"});sellerId=inquiry.sellerId;}else if(input.listingId){const listing=await prisma.listing.findFirst({where:{id:input.listingId,status:"ACTIVE"},select:{sellerId:true}});if(!listing)return res.status(404).json({error:"active_listing_not_found"});sellerId=listing.sellerId;}else{return res.status(400).json({error:"inquiry_or_listing_required"});}
 if(input.requiresColdChain&&input.temperatureMinC!==undefined&&input.temperatureMaxC!==undefined&&input.temperatureMinC>input.temperatureMaxC)return res.status(400).json({error:"invalid_temperature_range"});
 const f=await prisma.freightRequest.create({data:{...input,buyerId:req.session.userId!,sellerId:sellerId!,requestedPickupAt:input.requestedPickupAt?new Date(input.requestedPickupAt):undefined}});res.status(201).json({id:f.id,status:f.status,note:"Freight request recorded. No carrier, vehicle, temperature-controlled capacity or collection slot is booked until a carrier confirms."});
}catch(e){next(e);}});
router.get("/freight/mine",requireAuth,async(req,res,next)=>{try{const seller=await prisma.sellerProfile.findUnique({where:{userId:req.session.userId!},select:{id:true}});const items=await prisma.freightRequest.findMany({where:{OR:[{buyerId:req.session.userId!},...(seller?[{sellerId:seller.id}]:[])]},orderBy:{createdAt:"desc"},take:100});res.json({items:items.map(x=>({...x,quotedCostMinor:x.quotedCostMinor?.toString()??null}))});}catch(e){next(e);}});
router.post("/admin/freight/:id/carrier-update",...admin,async(req,res,next)=>{try{const input=z.object({status:z.enum(["QUOTED","BOOKED","IN_TRANSIT","DELIVERED","CANCELLED","FAILED"]),carrierName:z.string().trim().min(2).max(120).optional(),vehicleType:z.string().trim().max(100).optional(),quotedCostMinor:z.number().int().nonnegative().max(100000000000).optional(),trackingReference:z.string().trim().max(150).optional(),proofReference:z.string().trim().max(500).optional()}).strict().parse(req.body);const f=await prisma.freightRequest.update({where:{id:String(req.params.id)},data:{...input,quotedCostMinor:input.quotedCostMinor===undefined?undefined:BigInt(input.quotedCostMinor)}});await prisma.auditEvent.create({data:{actorId:req.session.userId,action:"freight_status_updated",targetType:"FreightRequest",targetId:f.id,metadata:{status:input.status}}});res.json({id:f.id,status:f.status,quotedCostMinor:f.quotedCostMinor?.toString()??null});}catch(e){next(e);}});

// Sellers attest to current availability; these are dated claims, never a supply guarantee.
router.post("/seller/listings/:id/confirm-supply",requireAuth,async(req,res,next)=>{try{const input=z.object({confirmedQuantity:z.number().int().min(0).max(100000000),availableUntil:z.string().datetime().optional(),expectedNextRestock:z.string().datetime().optional(),note:z.string().trim().max(500).optional()}).strict().parse(req.body);const seller=await prisma.sellerProfile.findUnique({where:{userId:req.session.userId!}});if(!seller)return res.status(404).json({error:"seller_profile_not_found"});const listing=await prisma.listing.findFirst({where:{id:String(req.params.id),sellerId:seller.id},select:{id:true}});if(!listing)return res.status(404).json({error:"listing_not_found"});const c=await prisma.$transaction(async tx=>{const x=await tx.supplyConfirmation.create({data:{listingId:listing.id,sellerId:seller.id,...input,availableUntil:input.availableUntil?new Date(input.availableUntil):undefined,expectedNextRestock:input.expectedNextRestock?new Date(input.expectedNextRestock):undefined}});await tx.listing.update({where:{id:listing.id},data:{stock:input.confirmedQuantity,lastStockConfirmedAt:new Date(),supplyReliabilityNote:input.note}});return x;});res.status(201).json({id:c.id,confirmedQuantity:c.confirmedQuantity,confirmedAt:c.confirmedAt,note:"Seller-declared stock snapshot only; it is not independently verified or reserved."});}catch(e){next(e);}});

// Sellers control their contact channel and explicit notification opt-in.
router.patch("/seller/contact",requireAuth,async(req,res,next)=>{try{const input=z.object({contactPhone:z.string().regex(/^\\+?[1-9][0-9]{7,14}$/).nullable(),notificationsOptIn:z.boolean(),preferredNotificationChannel:z.enum(["SMS","WHATSAPP"]).default("SMS")}).strict().parse(req.body);const seller=await prisma.sellerProfile.findUnique({where:{userId:req.session.userId!}});if(!seller)return res.status(404).json({error:"seller_profile_not_found"});const updated=await prisma.sellerProfile.update({where:{id:seller.id},data:{contactPhone:input.contactPhone,notificationsOptIn:input.notificationsOptIn,preferredNotificationChannel:input.preferredNotificationChannel}});res.json({contactPhone:updated.contactPhone,notificationsOptIn:updated.notificationsOptIn,preferredNotificationChannel:updated.preferredNotificationChannel});}catch(e){next(e);}});

// Notification queue: recipients must be opted-in sellers whose verified contact is on file.
router.post("/notifications/queue",requireAuth,async(req,res,next)=>{try{const input=z.object({channel:z.enum(["SMS","WHATSAPP"]),template:z.enum(["RFQ_RECEIVED","QUOTE_REMINDER","INSPECTION_UPDATE","FREIGHT_UPDATE","SUPPLY_CONFIRMATION"]),payload:z.record(z.string(),z.union([z.string(),z.number(),z.boolean()]))}).strict().parse(req.body);const seller=await prisma.sellerProfile.findUnique({where:{userId:req.session.userId!}});if(!seller||!seller.contactPhone||!seller.notificationsOptIn)return res.status(403).json({error:"seller_notification_consent_required"});const n=await prisma.notificationOutbox.create({data:{recipientUserId:req.session.userId,recipientPhone:seller.contactPhone,channel:input.channel,template:input.template,payload:input.payload}});res.status(202).json({id:n.id,status:n.status});}catch(e){next(e);}});
router.get("/admin/notifications",...admin,async(_req,res,next)=>{try{const items=await prisma.notificationOutbox.findMany({orderBy:{createdAt:"desc"},take:100});res.json({items});}catch(e){next(e);}});
router.post("/admin/notifications/dispatch",...admin,async(req,res,next)=>{try{const input=z.object({limit:z.number().int().min(1).max(100).default(25)}).strict().parse(req.body||{});const result=await dispatchQueuedNotifications(input.limit);res.json({...result,note:"SENT means accepted by the messaging provider, not proof the handset displayed or read the message."});}catch(e){next(e);}});

// Full seller USSD actions. Selection IDs are pinned in the server-side session state so
// a changing list cannot redirect a quote or stock update to another record.
router.post("/ussd/callback",async(req,res,next)=>{try{
 const secret=process.env.USSD_CALLBACK_SECRET||"";const supplied=String(req.get("x-ussd-secret")||req.query.token||"");
 if(!secret||!safeEqual(secret,supplied))return res.status(401).type("text/plain").send("END Service unavailable");
 const input=z.object({sessionId:z.string().min(3).max(120),phoneNumber:z.string().regex(/^\+?[1-9][0-9]{7,14}$/),serviceCode:z.string().max(40).optional(),text:z.string().max(500).default("")}).strict().parse(req.body);
 const phone=phoneE164(input.phoneNumber);const seller=await prisma.sellerProfile.findFirst({where:{contactPhone:{in:[phone,phone.replace(/^\+/,"")]},status:{in:["VERIFIED_INDIVIDUAL","VERIFIED_BUSINESS","TRUSTED"]}},select:{id:true,userId:true}});
 const prior=await prisma.ussdSession.findUnique({where:{sessionCode:input.sessionId}});
 const priorState=prior&&prior.expiresAt>new Date()&&prior.phoneNumber===phone&&prior.state&&typeof prior.state==="object"&&!Array.isArray(prior.state)?prior.state as Record<string,unknown>:{};
 let state:Record<string,unknown>={};let response="";const parts=input.text===""?[]:input.text.split("*");
 const selection=(v:string|undefined,count:number)=>{const n=Number(v);return Number.isInteger(n)&&n>=1&&n<=count?n-1:-1;};
 if(!seller) response="END Your number is not linked to a verified ONE MARKET seller. Link it in your seller profile first.";
 else if(parts.length===0) response="CON ONE MARKET Producer Menu\n1. Supplier requests\n2. Update stock\n3. Confirm availability\n0. Exit";
 else if(parts[0]==="0") response="END Thank you for using ONE MARKET.";
 else if(parts[0]==="1"&&parts.length===1){
  const rows=await prisma.supplierInquiry.findMany({where:{sellerId:seller.id,status:{in:["OPEN","NEEDS_CLARIFICATION"]}},include:{listing:{select:{title:true}}},orderBy:{createdAt:"desc"},take:5});
  state={kind:"inquiries",ids:rows.map(x=>x.id)};response=rows.length?"CON Open requests (choose number):\n"+rows.map((x,i)=>`${i+1}. ${x.listing.title.slice(0,28)} x${x.requestedQuantity}`).join("\n")+"\n0. Back":"END No open requests.";
 } else if(parts[0]==="1"&&parts.length===2){
  const ids=Array.isArray(priorState.ids)?priorState.ids.filter((x):x is string=>typeof x==="string"):[];const idx=selection(parts[1],ids.length);const id=idx>=0?ids[idx]:undefined;
  const selected=id?await prisma.supplierInquiry.findFirst({where:{id,sellerId:seller.id,status:{in:["OPEN","NEEDS_CLARIFICATION"]}},include:{listing:{select:{title:true}}}}):null;
  state={kind:"quote",inquiryId:selected?.id};response=selected?`CON ${selected.listing.title.slice(0,32)}: ${selected.requestedQuantity} units. Enter unit price in KES (whole number):`:"END Request selection expired or invalid. Dial again.";
 } else if(parts[0]==="1"&&parts.length===3){
  const unit=Number(parts[2]);const id=typeof priorState.inquiryId==="string"?priorState.inquiryId:"";
  const selected=id?await prisma.supplierInquiry.findFirst({where:{id,sellerId:seller.id,status:{in:["OPEN","NEEDS_CLARIFICATION"]}},select:{id:true,requestedQuantity:true}}):null;
  if(!selected||!Number.isSafeInteger(unit)||unit<=0||unit>100000000)response="END Invalid or expired request, or invalid price.";
  else{state={kind:"quote_price",inquiryId:id,unit};response=`CON Enter estimated delivery days for ${selected.requestedQuantity} units:`;}
 } else if(parts[0]==="1"&&parts.length===4){
  const unit=Number(priorState.unit);const days=Number(parts[3]);const id=typeof priorState.inquiryId==="string"?priorState.inquiryId:"";
  if(!id||!Number.isSafeInteger(unit)||unit<=0||!Number.isSafeInteger(days)||days<1||days>365)response="END Invalid or expired quote details.";
  else{const q=await prisma.supplierInquiry.updateMany({where:{id,sellerId:seller.id,status:{in:["OPEN","NEEDS_CLARIFICATION"]}},data:{quotedUnitPriceMinor:BigInt(unit)*100n,quoteCurrency:"KES",quotedDeliveryDays:days,quoteSubmittedAt:new Date(),status:"QUOTED",sellerResponse:"Quote submitted through USSD."}});response=q.count?"END Your quotation was submitted. Sign in to add transport, quality and other costs.":"END This request has already changed. Please refresh your account.";}
 } else if(parts[0]==="2"&&parts.length===1){
  const rows=await prisma.listing.findMany({where:{sellerId:seller.id,status:"ACTIVE"},select:{id:true,title:true,stock:true},orderBy:{createdAt:"desc"},take:5});state={kind:"stock_list",ids:rows.map(x=>x.id)};response=rows.length?"CON Stock update (choose listing):\n"+rows.map((x,i)=>`${i+1}. ${x.title.slice(0,24)} (${x.stock})`).join("\n"):"END No active listings.";
 } else if(parts[0]==="2"&&parts.length===2){
  const ids=Array.isArray(priorState.ids)?priorState.ids.filter((x):x is string=>typeof x==="string"):[];const idx=selection(parts[1],ids.length);const id=idx>=0?ids[idx]:undefined;
  const selected=id?await prisma.listing.findFirst({where:{id,sellerId:seller.id,status:"ACTIVE"},select:{id:true,title:true}}):null;state={kind:"stock_item",listingId:selected?.id};response=selected?`CON Enter new available quantity for ${selected.title.slice(0,25)}:`:"END Listing selection expired or invalid. Dial again.";
 } else if(parts[0]==="2"&&parts.length===3){
  const id=typeof priorState.listingId==="string"?priorState.listingId:"";const qty=Number(parts[2]);const selected=id?await prisma.listing.findFirst({where:{id,sellerId:seller.id,status:"ACTIVE"},select:{id:true}}):null;
  if(!selected||!Number.isSafeInteger(qty)||qty<0||qty>100000000)response="END Invalid or expired listing or quantity.";
  else{await prisma.$transaction(async tx=>{const changed=await tx.listing.updateMany({where:{id:selected.id,sellerId:seller.id,status:"ACTIVE"},data:{stock:qty,lastStockConfirmedAt:new Date()}});if(changed.count!==1)throw new Error("listing_unavailable");await tx.supplyConfirmation.create({data:{listingId:selected.id,sellerId:seller.id,confirmedQuantity:qty,note:"Seller confirmed via USSD."}});});response="END Stock updated. This is a seller declaration, not independent verification.";}
 } else if(parts[0]==="3"&&parts.length===1){
  const rows=await prisma.listing.findMany({where:{sellerId:seller.id,status:"ACTIVE"},select:{id:true,title:true,stock:true},orderBy:{createdAt:"desc"},take:5});state={kind:"availability_list",ids:rows.map(x=>x.id)};response=rows.length?"CON Choose listing to confirm availability:\n"+rows.map((x,i)=>`${i+1}. ${x.title.slice(0,24)} (${x.stock})`).join("\n"):"END No active listings.";
 } else if(parts[0]==="3"&&parts.length===2){
  const ids=Array.isArray(priorState.ids)?priorState.ids.filter((x):x is string=>typeof x==="string"):[];const idx=selection(parts[1],ids.length);const id=idx>=0?ids[idx]:undefined;
  const selected=id?await prisma.listing.findFirst({where:{id,sellerId:seller.id,status:"ACTIVE"},select:{id:true,title:true}}):null;state={kind:"availability_item",listingId:selected?.id};response=selected?`CON Enter quantity currently available for ${selected.title.slice(0,24)}:`:"END Listing selection expired or invalid. Dial again.";
 } else if(parts[0]==="3"&&parts.length===3){
  const id=typeof priorState.listingId==="string"?priorState.listingId:"";const qty=Number(parts[2]);const selected=id?await prisma.listing.findFirst({where:{id,sellerId:seller.id,status:"ACTIVE"},select:{id:true}}):null;
  if(!selected||!Number.isSafeInteger(qty)||qty<0||qty>100000000)response="END Invalid or expired listing or quantity.";
  else{await prisma.$transaction(async tx=>{const changed=await tx.listing.updateMany({where:{id:selected.id,sellerId:seller.id,status:"ACTIVE"},data:{stock:qty,lastStockConfirmedAt:new Date()}});if(changed.count!==1)throw new Error("listing_unavailable");await tx.supplyConfirmation.create({data:{listingId:selected.id,sellerId:seller.id,confirmedQuantity:qty,note:"Availability confirmed via USSD."}});});response="END Availability confirmation recorded.";}
 } else response="END Invalid choice or expired session. Dial again to restart.";
 await prisma.ussdSession.upsert({where:{sessionCode:input.sessionId},create:{sessionCode:input.sessionId,phoneNumber:phone,serviceCode:input.serviceCode,currentStep:parts.join("*")||"MENU",expiresAt:new Date(Date.now()+10*60*1000),state:state as any},update:{phoneNumber:phone,serviceCode:input.serviceCode,currentStep:parts.join("*")||"MENU",expiresAt:new Date(Date.now()+10*60*1000),state:state as any}});
 res.status(200).type("text/plain").send(response);
 }catch(e){next(e);}});

// Supply assurance: seller may reserve a quantity against one live buyer RFQ. Reservations expire and stock is restored on release.
router.post("/seller/inquiries/:id/reserve-supply",requireAuth,async(req,res,next)=>{try{const input=z.object({quantity:z.number().int().positive().max(1000000),hours:z.number().int().min(1).max(72).default(24)}).strict().parse(req.body);const seller=await prisma.sellerProfile.findUnique({where:{userId:req.session.userId!}});if(!seller)return res.status(404).json({error:"seller_profile_not_found"});const inquiry=await prisma.supplierInquiry.findFirst({where:{id:String(req.params.id),sellerId:seller.id,status:{in:["OPEN","NEEDS_CLARIFICATION","QUOTED"]}}});if(!inquiry)return res.status(404).json({error:"open_supplier_request_not_found"});const listing=await prisma.listing.findUnique({where:{id:inquiry.listingId},select:{lastStockConfirmedAt:true}});if(!listing)return res.status(404).json({error:"listing_not_found"});if(input.quantity>inquiry.requestedQuantity)return res.status(400).json({error:"reservation_exceeds_requested_quantity"});if(!listing.lastStockConfirmedAt||Date.now()-listing.lastStockConfirmedAt.getTime()>48*3600000)return res.status(409).json({error:"fresh_stock_confirmation_required",note:"Confirm listing availability within the last 48 hours before reserving stock."});const result=await prisma.$transaction(async tx=>{const expired=await tx.supplyReservation.findMany({where:{listingId:inquiry.listingId,status:"ACTIVE",expiresAt:{lte:new Date()}},select:{id:true,quantity:true}});for(const old of expired){const changed=await tx.supplyReservation.updateMany({where:{id:old.id,status:"ACTIVE",expiresAt:{lte:new Date()}},data:{status:"EXPIRED"}});if(changed.count)await tx.listing.update({where:{id:inquiry.listingId},data:{stock:{increment:old.quantity}}});}const updated=await tx.listing.updateMany({where:{id:inquiry.listingId,stock:{gte:input.quantity},status:"ACTIVE"},data:{stock:{decrement:input.quantity}}});if(updated.count!==1)throw new Error("insufficient_available_stock");return tx.supplyReservation.create({data:{listingId:inquiry.listingId,sellerId:seller.id,inquiryId:inquiry.id,quantity:input.quantity,expiresAt:new Date(Date.now()+input.hours*3600000)}});});res.status(201).json({id:result.id,quantity:result.quantity,expiresAt:result.expiresAt,status:result.status,note:"Temporary stock reservation created. This improves availability confidence but does not guarantee production, delivery or quality."});}catch(e:any){if(e?.message==="insufficient_available_stock")return res.status(409).json({error:"insufficient_available_stock"});next(e);}});
router.get("/seller/supply-reservations",requireAuth,async(req,res,next)=>{try{const seller=await prisma.sellerProfile.findUnique({where:{userId:req.session.userId!},select:{id:true}});if(!seller)return res.status(404).json({error:"seller_profile_not_found"});const items=await prisma.supplyReservation.findMany({where:{sellerId:seller.id},orderBy:{createdAt:"desc"},take:100});res.json({items});}catch(e){next(e);}});
router.post("/seller/supply-reservations/:id/release",requireAuth,async(req,res,next)=>{try{const seller=await prisma.sellerProfile.findUnique({where:{userId:req.session.userId!}});if(!seller)return res.status(404).json({error:"seller_profile_not_found"});const reservation=await prisma.supplyReservation.findFirst({where:{id:String(req.params.id),sellerId:seller.id,status:"ACTIVE"}});if(!reservation)return res.status(404).json({error:"active_reservation_not_found"});await prisma.$transaction(async tx=>{const changed=await tx.supplyReservation.updateMany({where:{id:reservation.id,status:"ACTIVE"},data:{status:"RELEASED"}});if(changed.count)await tx.listing.update({where:{id:reservation.listingId},data:{stock:{increment:reservation.quantity}}});});res.json({id:reservation.id,status:"RELEASED",restoredQuantity:reservation.quantity});}catch(e){next(e);}});
router.post("/admin/supply-reservations/expire",...admin,async(_req,res,next)=>{try{const result=await expireSupplyReservationsBatch();res.json({...result,note:"Expired reservations are also processed automatically by the application worker."});}catch(e){next(e);}});


// Consolidated operations workbench: pending freight and inspection jobs with partner capability context.
router.get("/admin/operations-queues", ...owner, async (_req,res,next) => { try {
 const [freight, inspections, partners] = await Promise.all([
  prisma.freightRequest.findMany({where:{status:{in:["REQUESTED","QUOTED","BOOKED","IN_TRANSIT"]}},orderBy:{createdAt:"asc"},take:100,include:{partner:{select:{id:true,name:true,status:true,supportsColdChain:true}}}}),
  prisma.qualityInspection.findMany({where:{status:{in:["REQUESTED","ACCEPTED","SCHEDULED","IN_PROGRESS"]}},orderBy:{createdAt:"asc"},take:100,include:{partner:{select:{id:true,name:true,status:true}}}}),
  prisma.operationalPartner.findMany({where:{status:"ACTIVE"},select:{id:true,name:true,kind:true,supportsColdChain:true,serviceRegions:true},orderBy:{name:"asc"}})
 ]);
 res.json({
  freight:freight.map(x=>({...x,quotedCostMinor:x.quotedCostMinor?.toString()??null})),
  inspections,
  partners,
  summary:{freightOpen:freight.length,freightUnassigned:freight.filter(x=>!x.partnerId).length,coldChainUnassigned:freight.filter(x=>x.requiresColdChain&&!x.partnerId).length,inspectionsOpen:inspections.length,inspectionsUnassigned:inspections.filter(x=>!x.partnerId).length}
 });
} catch(e){next(e);} });

export default router;
