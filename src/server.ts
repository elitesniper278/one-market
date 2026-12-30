import "dotenv/config";
import express from "express";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { spawn } from "node:child_process";
import helmet from "helmet";
import cors from "cors";
import session from "express-session";
import Redis from "ioredis";
import { createHash } from "node:crypto";
import { prisma } from "./db";
import { PrismaSessionStore } from "./prisma-session-store";
import authRoutes from "./routes/auth";
import marketplaceRoutes from "./routes/marketplace";
import paymentRoutes from "./routes/payments";
import messageRoutes from "./routes/messages";
import workflowRoutes from "./routes/workflows";
import producerServicesRoutes, { dispatchQueuedNotifications, expireSupplyReservationsBatch } from "./routes/producer-services";

import assuranceRoutes, { sweepOrders } from "./routes/assurance";

import { triageComplaints } from "./triage";
import { darajaIsConfigured } from "./daraja-client";
const app=express();
const production=process.env.NODE_ENV==="production";
const origin=process.env.APP_ORIGIN;
if(!origin) throw new Error("APP_ORIGIN is required");
let parsedOrigin: URL;
try { parsedOrigin = new URL(origin); } catch { throw new Error("APP_ORIGIN must be a valid absolute URL"); }
if (parsedOrigin.origin !== origin || (production && parsedOrigin.protocol !== "https:")) throw new Error("APP_ORIGIN must be an origin URL and use HTTPS in production");
if(!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length<32 || process.env.SESSION_SECRET === "replace-with-at-least-32-random-bytes") throw new Error("SESSION_SECRET must be a unique secret of at least 32 characters");
if (production && /change-this|localhost|127\.0\.0\.1/i.test(process.env.DATABASE_URL || "")) throw new Error("Production DATABASE_URL must not use local or example credentials");
if (production && /localhost|127\.0\.0\.1/i.test(process.env.REDIS_URL || "")) throw new Error("Production REDIS_URL must point to a managed/private Redis service");
const rateLimitMode=process.env.RATE_LIMIT_MODE||"redis";
if(!["redis","memory"].includes(rateLimitMode))throw new Error("RATE_LIMIT_MODE must be redis or memory");
if(rateLimitMode==="memory"&&(process.env.ONE_MARKET_STAGING!=="true"||process.env.PAYMENT_PROVIDER!=="disabled"))throw new Error("Memory rate limiting is allowed only in an explicitly marked no-payment staging environment");
const redis=rateLimitMode==="redis"?new Redis(process.env.REDIS_URL||"redis://127.0.0.1:6379",{maxRetriesPerRequest:2,enableReadyCheck:true}):null;
const localCounters=new Map<string,{count:number;expiresAt:number}>();
async function incrementRateCounter(key:string,windowMs:number){
 if(redis)return Number(await redis.eval("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]); end; return n",1,key,String(windowMs)));
 const now=Date.now();let entry=localCounters.get(key);if(!entry||entry.expiresAt<=now){entry={count:0,expiresAt:now+windowMs};localCounters.set(key,entry);}entry.count+=1;
 if(localCounters.size>10000){for(const [k,v] of localCounters)if(v.expiresAt<=now)localCounters.delete(k);}
 return entry.count;
}
// Trust only the explicitly configured number of ingress proxy hops. A hard-coded
// hop count can let clients spoof IP-based throttling behind a different topology.
const trustProxyHopsRaw = process.env.TRUST_PROXY_HOPS ?? "0";
if (!/^\d+$/.test(trustProxyHopsRaw)) throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 3");
const trustProxyHops = Number(trustProxyHopsRaw);
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 3) throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 3");
app.set("trust proxy", trustProxyHops);
app.disable("x-powered-by");
app.use(helmet({
  crossOriginEmbedderPolicy:false,
  // Browser scripts are external files; inline script execution is blocked. Inline styles remain for prototype styling.
  contentSecurityPolicy:{directives:{defaultSrc:["'self'"],baseUri:["'self'"],objectSrc:["'none'"],frameAncestors:["'none'"],formAction:["'self'"],imgSrc:["'self'","data:","https:"],styleSrc:["'self'","'unsafe-inline'"],scriptSrc:["'self'"],upgradeInsecureRequests:production?[]:null}}
}));
app.use(cors({origin,credentials:true,methods:["GET","POST","PATCH","DELETE"],allowedHeaders:["Content-Type","X-CSRF-Token"]}));
app.use(express.urlencoded({extended:false,limit:"16kb"}));
app.use(express.json({limit:"32kb",type:"application/json"}));
app.use(session({name:"om.sid",secret:process.env.SESSION_SECRET,resave:false,saveUninitialized:false,store:new PrismaSessionStore(),cookie:{httpOnly:true,secure:production,sameSite:"lax",maxAge:1000*60*60*8,path:"/"}}));
// Session-bound synchronizer token for browser mutations. The token is never stored in a cookie.
app.get("/api/security/csrf",(req,res,next)=>{
  if(!req.session.csrfToken) req.session.csrfToken=randomBytes(32).toString("hex");
  req.session.save(err=>{if(err)return next(err);res.setHeader("Cache-Control","no-store");res.json({csrfToken:req.session.csrfToken});});
});
const csrfExemptPaths=new Set(["/payments/webhooks/flutterwave","/payments/webhooks/daraja","/producer-services/ussd/callback","/producer-services/partners/callback"]);
app.use("/api",(req,res,next)=>{
  if(!["POST","PATCH","PUT","DELETE"].includes(req.method)||csrfExemptPaths.has(req.path)) return next();
  const supplied=req.get("x-csrf-token")||"";
  const expected=req.session.csrfToken||"";
  const a=Buffer.from(supplied,"utf8"), b=Buffer.from(expected,"utf8");
  if(!expected||a.length!==b.length||!timingSafeEqual(a,b)) return res.status(403).json({error:"csrf_validation_failed"});
  next();
});
// Redis is an expendable shared rate-limit cache only; browser sessions are durable in PostgreSQL.
function redisRateLimit(limit: number, windowMs: number, skip?: (req: express.Request) => boolean) {
  return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (skip?.(req)) return next();
    try {
      const identity = createHash("sha256").update(`${req.ip || req.socket.remoteAddress || "unknown"}|${req.baseUrl}|${req.path}`).digest("hex");
      const key = `om:ratelimit:${identity}:${Math.floor(Date.now()/windowMs)}`;
      const count = await incrementRateCounter(key,windowMs);
      res.setHeader("RateLimit-Limit", String(limit));
      res.setHeader("RateLimit-Remaining", String(Math.max(0, limit-count)));
      if (count > limit) return res.status(429).json({error:"rate_limit_exceeded",retryAfterSeconds:Math.ceil(windowMs/1000)});
      next();
    } catch {
      return res.status(503).json({error:"rate_limit_service_unavailable"});
    }
  };
}
app.use("/api", redisRateLimit(120, 15*60*1000));
// Login throttling is deliberately layered: a per-account limit is primary, while
// the shared-IP ceiling is higher so mobile-carrier NATs do not lock out whole groups.
app.use("/api/auth/login", async (req, res, next) => {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0,254) : "unknown";
    const accountKey = createHash("sha256").update(email).digest("hex");
    const ipKey = createHash("sha256").update(req.ip || req.socket.remoteAddress || "unknown").digest("hex");
    const windowMs = 15 * 60 * 1000;
    const bucket = Math.floor(Date.now() / windowMs);
    const increment = async (key: string, ttl: number) => incrementRateCounter(key,ttl);
    const [accountCount, ipCount] = await Promise.all([
      increment(`om:login:account:${accountKey}:${bucket}`, windowMs),
      increment(`om:login:ip:${ipKey}:${bucket}`, windowMs)
    ]);
    const retryAfter = Math.ceil((windowMs - (Date.now() % windowMs)) / 1000);
    res.setHeader("RateLimit-Policy", "15;w=900, 40;w=900");
    if (accountCount > 15 || ipCount > 40) {
      res.setHeader("Retry-After", String(retryAfter));
      return res.status(429).json({ error: "login_rate_limited", retryAfterSeconds: retryAfter,
        note: accountCount > 15 ? "Too many attempts for this account. Try again later or use account recovery." : "Too many login attempts from this network. Wait briefly and retry." });
    }
    next();
  } catch {
    return res.status(503).json({ error: "rate_limit_service_unavailable" });
  }
});
app.use("/api/auth", redisRateLimit(120, 15*60*1000, req=>req.path==="/me"));
// Origin check for state-changing browser requests; cookie sessions are not accepted cross-origin.
app.use("/api",(req,res,next)=>{if(["POST","PATCH","PUT","DELETE"].includes(req.method)){const reqOrigin=req.get("origin");if(req.path==="/payments/webhooks/flutterwave" || req.path==="/payments/webhooks/daraja" || req.path==="/producer-services/ussd/callback" || req.path==="/producer-services/partners/callback") return next(); if(reqOrigin!==origin)return res.status(403).json({error:"origin_not_allowed"});}next();});
app.get("/api/health/live",(_req,res)=>res.json({ok:true,service:"one-market-api"}));
app.get("/api/health/ready",async(_req,res)=>{
  try { await prisma.$queryRaw`SELECT 1`; const pong = redis ? await redis.ping() : "MEMORY";
    if (pong !== "PONG" && pong !== "MEMORY") throw new Error("rate_limit_store_not_ready");
    return res.json({ok:true,service:"one-market-api",dependencies:{database:"ready",sessions:"postgresql",rateLimitCache:redis?"redis-ready":"memory-staging"}});
  } catch { return res.status(503).json({ok:false,service:"one-market-api",error:"dependency_not_ready"}); }
});
// Backward-compatible liveness endpoint; use /ready for deployment readiness checks.
app.get("/api/health",(_req,res)=>res.json({ok:true,service:"one-market-api"}));
// Public, non-secret launch configuration. An unset support email is intentionally omitted.
app.get("/api/config",(_req,res)=>res.json({
  launchCountry:"KE",
  launchCurrency:"KES",
  supportedCountries:["KE"],
  supportEmail:process.env.SUPPORT_EMAIL?.trim() || null,
  supportEmailConfigured:Boolean(process.env.SUPPORT_EMAIL?.trim()),
  paymentProvider:darajaIsConfigured() ? "daraja_sandbox" : process.env.PAYMENT_PROVIDER === "flutterwave" ? "flutterwave" : "disabled",
  livePaymentsEnabled:false
}));

if(process.env.ONE_MARKET_STAGING==="true"){
  app.get("/api/e2e/run/:token",async(req,res,next)=>{
    try{
      const expected=process.env.E2E_RUN_SECRET||"";const supplied=String(req.params.token||"");
      const a=Buffer.from(expected),b=Buffer.from(supplied);
      if(!expected||a.length!==b.length||!timingSafeEqual(a,b))return res.status(404).end();
      const prior=await prisma.auditEvent.findFirst({where:{targetType:"System",targetId:"staging-e2e",action:{in:["e2e_journey_run_started","e2e_journey_run_completed"]}}});
      if(prior)return res.status(410).json({error:"e2e_run_already_consumed"});
      const started=await prisma.auditEvent.create({data:{action:"e2e_journey_run_started",targetType:"System",targetId:"staging-e2e"}});
      res.setHeader("Cache-Control","no-store");res.setHeader("X-Robots-Tag","noindex, nofollow");
      const child=spawn(process.execPath,["scripts/smoke-journeys.mjs"],{env:{...process.env,E2E_BASE_URL:origin,E2E_ORDER_ID:process.env.E2E_ORDER_ID||"one-market-e2e-order"},stdio:["ignore","pipe","pipe"]});
      let stdout="";let stderr="";child.stdout.on("data",chunk=>stdout+=chunk.toString());child.stderr.on("data",chunk=>stderr+=chunk.toString());
      const timer=setTimeout(()=>child.kill("SIGKILL"),120000);
      child.on("error",async()=>{clearTimeout(timer);await prisma.auditEvent.update({where:{id:started.id},data:{action:"e2e_journey_run_failed",metadata:{reason:"runner_start_failed"}}});if(!res.headersSent)res.status(500).json({error:"e2e_runner_failed"});});
      child.on("close",async code=>{clearTimeout(timer);const passed=code===0;await prisma.auditEvent.update({where:{id:started.id},data:{action:passed?"e2e_journey_run_completed":"e2e_journey_run_failed",metadata:{exitCode:code,output:stdout.slice(-2500),error:stderr.slice(-1000)}}});if(!res.headersSent)res.status(passed?200:500).json({passed,exitCode:code,output:stdout.slice(-2500),error:stderr.slice(-1000)});});
    }catch(e){next(e);}
  });
}

app.use("/api/auth",authRoutes);
app.use("/api/marketplace",marketplaceRoutes);
app.use("/api/payments",paymentRoutes);
app.use("/api/messages",messageRoutes);
app.use("/api/workflows",workflowRoutes);
app.use("/api/producer-services",producerServicesRoutes);
app.use("/api/assurance",assuranceRoutes);
app.use(express.static("public",{dotfiles:"deny",index:"index.html",fallthrough:true,maxAge:production?"1h":0}));
app.use((err:any,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
 if(err?.name==="ZodError")return res.status(400).json({error:"invalid_request",details:err.issues?.map((x:any)=>({path:x.path,message:x.message}))});
 // Do not leak stack traces, SQL, credentials, or provider responses to clients.
 console.error("request_failed",{name:err?.name||"Error",message:production?"internal_error":err?.message});
 return res.status(500).json({error:"internal_error"});
});
const port=Number(process.env.PORT||4000);
const server=app.listen(port,()=>console.log(`ONE MARKET API listening on ${port}`));
// Single-process workers: retries queued notifications and restores expired reservations.
const notificationWorker=setInterval(()=>{void dispatchQueuedNotifications(25).catch(err=>console.error("notification_worker_failed",err?.message||"error"));},30_000);
const reservationWorker=setInterval(()=>{void expireSupplyReservationsBatch(200).catch(err=>console.error("reservation_worker_failed",err?.message||"error"));},60_000);
const orderWorker=setInterval(()=>{void sweepOrders().catch(err=>console.error("order_worker_failed",err?.message||"error"));},60_000);
orderWorker.unref(); setInterval(()=>{void triageComplaints().catch(()=>console.error("triage_worker_failed"));},60_000).unref(); notificationWorker.unref(); reservationWorker.unref();
async function shutdown(){clearInterval(notificationWorker);clearInterval(reservationWorker);server.close();await prisma.$disconnect();if(redis)await redis.quit();process.exit(0);}
process.on("SIGTERM",shutdown);process.on("SIGINT",shutdown);
