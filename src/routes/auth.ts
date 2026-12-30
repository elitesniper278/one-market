import { Router } from "express";
import argon2 from "argon2";
import { z } from "zod";
import { prisma } from "../db";
import { requireAuth } from "../security/auth";
const router = Router();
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
 req.session.userId=user.id; req.session.role=user.role; res.json({id:user.id,role:user.role});
}catch(e){next(e);}});
router.post("/password/change",requireAuth,async(req,res,next)=>{try{
 const input=z.object({currentPassword:z.string().min(1).max(128),newPassword:z.string().min(12).max(128)}).strict().parse(req.body);
 if(input.currentPassword===input.newPassword)return res.status(400).json({error:"new_password_must_be_different"});
 const user=await prisma.user.findUnique({where:{id:req.session.userId!},select:{id:true,passwordHash:true,disabledAt:true}});
 if(!user||user.disabledAt)return res.status(401).json({error:"account_unavailable"});
 const valid=await argon2.verify(user.passwordHash,input.currentPassword).catch(()=>false);
 if(!valid)return res.status(403).json({error:"current_password_invalid"});
 const passwordHash=await argon2.hash(input.newPassword,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1});
 await prisma.$transaction(async db=>{await db.user.update({where:{id:user.id},data:{passwordHash}});await db.auditEvent.create({data:{actorId:user.id,action:"account_password_changed",targetType:"User",targetId:user.id}});});
 const userId=req.session.userId!;
 await new Promise<void>((resolve,reject)=>req.session.regenerate(err=>err?reject(err):resolve()));
 req.session.userId=userId;
 await new Promise<void>((resolve,reject)=>req.session.save(err=>err?reject(err):resolve()));
 res.setHeader("Cache-Control","no-store");
 res.json({changed:true,message:"Password changed and this session renewed. A verified recovery channel is not yet configured, so lost-password reset remains unavailable."});
}catch(e){next(e);}});
router.post("/logout",(req,res)=>req.session.destroy(()=>{res.clearCookie("om.sid");res.status(204).end();}));
router.get("/me",requireAuth,(req,res)=>res.setHeader("Cache-Control","no-store").json({id:req.session.userId,role:req.session.role}));
export default router;
