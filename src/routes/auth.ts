import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import argon2 from "argon2";
import { z } from "zod";
import { prisma } from "../db";
import { requireAuth } from "../security/auth";
const router = Router();
const recoveryLimiter = rateLimit({windowMs:15*60*1000,limit:5,standardHeaders:true,legacyHeaders:false,message:{error:"recovery_rate_limited"}});
const hashToken=(token:string)=>createHash("sha256").update(token).digest("hex");
async function sendAuthEmail(to:string,subject:string,html:string){
 const key=process.env.RESEND_API_KEY;const from=process.env.AUTH_EMAIL_FROM;
 if(!key||!from)throw new Error("recovery_email_not_configured");
 const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},body:JSON.stringify({from,to,subject,html}),signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw new Error("recovery_email_delivery_failed");
}
// A valid Argon2id hash of a random, discarded value keeps unknown-account login
// attempts on the same expensive verification path as known accounts.
const DUMMY_PASSWORD_HASH = "$argon2id$v=19$m=19456,t=2,p=1$+0PFKsU8Fc5B7IJjYRazMQ$vIZS16OfOKCy9Vq7NKGLWnovnk6GLjQTT6HCPmPlrBc";
const signupSchema = z.object({ email: z.string().email().max(254).transform(v=>v.toLowerCase()), password: z.string().min(12).max(128), displayName: z.string().trim().min(2).max(80), phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/) }).strict();
const loginSchema = z.object({ email: z.string().email().max(254).transform(v=>v.toLowerCase()), password: z.string().min(1).max(128) }).strict();
router.post("/register", async (req,res,next)=>{ try {
  const input=signupSchema.parse(req.body);
  const exists=await prisma.user.findUnique({where:{email:input.email},select:{id:true}});
  // Do not disclose whether an email address is already registered. Account
  // activation instructions can be added when the verified-email provider is configured.
  if(!exists) {
    const passwordHash=await argon2.hash(input.password,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1});
    await prisma.user.create({data:{email:input.email,phone:input.phone,passwordHash,displayName:input.displayName}});
  } else {
    // Keep the expensive password operation on the duplicate path too, reducing
    // timing differences that could otherwise reveal whether the address exists.
    await argon2.verify(DUMMY_PASSWORD_HASH,input.password).catch(()=>false);
  }
  res.status(202).json({message:"If this address can be registered, account setup can continue. You may now try signing in."});
 } catch(e){
   // A concurrent registration can win the unique-email race. Return the same
   // response as the ordinary duplicate path rather than exposing a DB conflict.
   if((e as any)?.code === "P2002") return res.status(202).json({message:"If this address can be registered, account setup can continue. You may now try signing in."});
   next(e);
 } });
router.post("/login", async(req,res,next)=>{try{
 const input=loginSchema.parse(req.body); const user=await prisma.user.findUnique({where:{email:input.email}});
 const hash = user?.passwordHash || DUMMY_PASSWORD_HASH;
 const passwordValid = await argon2.verify(hash,input.password).catch(()=>false);
 if(!user || user.disabledAt || !passwordValid) return res.status(401).json({error:"invalid_credentials"});
 await new Promise<void>((resolve,reject)=>req.session.regenerate(err=>err?reject(err):resolve()));
 req.session.userId=user.id; req.session.role=user.role; req.session.authVersion=user.authVersion; res.json({id:user.id,role:user.role});
}catch(e){next(e);}});
router.post("/password/change",requireAuth,async(req,res,next)=>{try{
 const input=z.object({currentPassword:z.string().min(1).max(128),newPassword:z.string().min(12).max(128)}).strict().parse(req.body);
 if(input.currentPassword===input.newPassword)return res.status(400).json({error:"new_password_must_be_different"});
 const user=await prisma.user.findUnique({where:{id:req.session.userId!},select:{id:true,passwordHash:true,disabledAt:true}});
 if(!user||user.disabledAt)return res.status(401).json({error:"account_unavailable"});
 const valid=await argon2.verify(user.passwordHash,input.currentPassword).catch(()=>false);
 if(!valid)return res.status(403).json({error:"current_password_invalid"});
 const passwordHash=await argon2.hash(input.newPassword,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1});
 const newAuthVersion=await prisma.$transaction(async db=>{const changed=await db.user.update({where:{id:user.id},data:{passwordHash,authVersion:{increment:1}},select:{authVersion:true}});await db.auditEvent.create({data:{actorId:user.id,action:"account_password_changed",targetType:"User",targetId:user.id}});return changed.authVersion;});
 const userId=req.session.userId!;
 await new Promise<void>((resolve,reject)=>req.session.regenerate(err=>err?reject(err):resolve()));
 req.session.userId=userId;req.session.authVersion=newAuthVersion;
 await new Promise<void>((resolve,reject)=>req.session.save(err=>err?reject(err):resolve()));
 res.setHeader("Cache-Control","no-store");
 res.json({changed:true,message:"Password changed. Other sessions have been revoked."});
}catch(e){next(e);}});

router.post("/email/verification/request",requireAuth,recoveryLimiter,async(req,res,next)=>{try{
 const user=await prisma.user.findUnique({where:{id:req.session.userId!},select:{id:true,email:true,emailVerifiedAt:true}});
 if(!user)return res.status(404).json({error:"account_unavailable"});
 if(user.emailVerifiedAt)return res.json({message:"Email is already verified."});
 if(!process.env.RESEND_API_KEY||!process.env.AUTH_EMAIL_FROM)return res.status(503).json({error:"email_delivery_not_configured"});
 const raw=randomBytes(32).toString("base64url");const tokenHash=hashToken(raw);const expiresAt=new Date(Date.now()+30*60*1000);
 await prisma.$transaction(async db=>{await db.authToken.updateMany({where:{userId:user.id,purpose:"VERIFY_EMAIL",consumedAt:null},data:{consumedAt:new Date()}});await db.authToken.create({data:{userId:user.id,purpose:"VERIFY_EMAIL",tokenHash,expiresAt}});});
 const url=`${process.env.APP_ORIGIN}/verify-email.html?token=${encodeURIComponent(raw)}`;
 await sendAuthEmail(user.email,"Verify your ONE MARKET email",`<p>Verify your ONE MARKET email address.</p><p><a href="${url}">Verify email</a></p><p>This link expires in 30 minutes. If you did not request it, ignore this email.</p>`);
 res.setHeader("Cache-Control","no-store");res.json({message:"Verification link sent if email delivery is configured."});
}catch(e){next(e);}});
router.post("/email/verification/confirm",recoveryLimiter,async(req,res,next)=>{try{
 const {token}=z.object({token:z.string().min(32).max(200)}).strict().parse(req.body);const tokenHash=hashToken(token);const now=new Date();
 const result=await prisma.$transaction(async db=>{const challenge=await db.authToken.findFirst({where:{tokenHash,purpose:"VERIFY_EMAIL",consumedAt:null,expiresAt:{gt:now}}});if(!challenge)return false;const consumed=await db.authToken.updateMany({where:{id:challenge.id,consumedAt:null},data:{consumedAt:now}});if(!consumed.count)return false;await db.user.update({where:{id:challenge.userId},data:{emailVerifiedAt:now}});await db.auditEvent.create({data:{actorId:challenge.userId,action:"account_email_verified",targetType:"User",targetId:challenge.userId}});return true;});
 res.setHeader("Cache-Control","no-store");res.status(result?200:400).json(result?{verified:true}:{error:"verification_link_invalid_or_expired"});
}catch(e){next(e);}});
router.post("/password/forgot",recoveryLimiter,async(req,res,next)=>{try{
 const {email}=z.object({email:z.string().email().max(254).transform(v=>v.toLowerCase())}).strict().parse(req.body);
 const user=await prisma.user.findUnique({where:{email},select:{id:true,email:true,emailVerifiedAt:true,disabledAt:true}});
 if(user?.emailVerifiedAt&&!user.disabledAt&&process.env.RESEND_API_KEY&&process.env.AUTH_EMAIL_FROM){
  const raw=randomBytes(32).toString("base64url");const tokenHash=hashToken(raw);const expiresAt=new Date(Date.now()+30*60*1000);
  await prisma.$transaction(async db=>{await db.authToken.updateMany({where:{userId:user.id,purpose:"PASSWORD_RESET",consumedAt:null},data:{consumedAt:new Date()}});await db.authToken.create({data:{userId:user.id,purpose:"PASSWORD_RESET",tokenHash,expiresAt}});});
  const url=`${process.env.APP_ORIGIN}/reset-password.html?token=${encodeURIComponent(raw)}`;
  await sendAuthEmail(user.email,"Reset your ONE MARKET password",`<p>A password reset was requested for your ONE MARKET account.</p><p><a href="${url}">Reset password</a></p><p>This link expires in 30 minutes and can only be used once. If you did not request it, ignore this email.</p>`);
 }
 res.setHeader("Cache-Control","no-store");res.status(202).json({message:"If the account has a verified email address, a password reset link will be sent."});
}catch(e){if((e as any)?.message==="recovery_email_delivery_failed"||(e as any)?.message==="recovery_email_not_configured")return res.status(202).json({message:"If the account has a verified email address, a password reset link will be sent."});next(e);}});
router.post("/password/reset",recoveryLimiter,async(req,res,next)=>{try{
 const input=z.object({token:z.string().min(32).max(200),newPassword:z.string().min(12).max(128)}).strict().parse(req.body);const now=new Date();const tokenHash=hashToken(input.token);
 const passwordHash=await argon2.hash(input.newPassword,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1});
 const changed=await prisma.$transaction(async db=>{const challenge=await db.authToken.findFirst({where:{tokenHash,purpose:"PASSWORD_RESET",consumedAt:null,expiresAt:{gt:now}},select:{id:true,userId:true}});if(!challenge)return false;const used=await db.authToken.updateMany({where:{id:challenge.id,consumedAt:null,expiresAt:{gt:now}},data:{consumedAt:now}});if(!used.count)return false;await db.user.update({where:{id:challenge.userId},data:{passwordHash,authVersion:{increment:1}}});await db.session.deleteMany({where:{data:{path:["userId"],equals:challenge.userId}}});await db.auditEvent.create({data:{actorId:challenge.userId,action:"account_password_reset",targetType:"User",targetId:challenge.userId}});return true;});
 res.setHeader("Cache-Control","no-store");res.status(changed?200:400).json(changed?{reset:true,message:"Password reset. Sign in again on all devices."}:{error:"reset_link_invalid_or_expired"});
}catch(e){next(e);}});

router.post("/logout",(req,res)=>req.session.destroy(()=>{res.clearCookie("om.sid");res.status(204).end();}));
router.get("/me",requireAuth,async(req,res,next)=>{try{const user=await prisma.user.findUnique({where:{id:req.session.userId!},select:{id:true,role:true,emailVerifiedAt:true}});if(!user)return res.status(401).json({error:"account_unavailable"});res.setHeader("Cache-Control","no-store");res.json({id:user.id,role:user.role,emailVerified:Boolean(user.emailVerifiedAt)});}catch(e){next(e);}});
export default router;
