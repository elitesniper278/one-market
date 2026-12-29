import { createHash, timingSafeEqual } from "node:crypto";

const sandboxBase = "https://sandbox.safaricom.co.ke";
const productionBase = "https://api.safaricom.co.ke";

export function normalizeKenyanPhone(value: string): string {
  const digits = value.replace(/[^0-9]/g, "");
  if (/^0[17][0-9]{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^[17][0-9]{8}$/.test(digits)) return `254${digits}`;
  if (/^254[17][0-9]{8}$/.test(digits)) return digits;
  throw new Error("invalid_kenyan_mpesa_phone");
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error("daraja_not_configured");
  return value;
}

export function darajaIsConfigured(): boolean {
  return process.env.PAYMENT_PROVIDER === "daraja" &&
    ["DARAJA_CONSUMER_KEY","DARAJA_CONSUMER_SECRET","DARAJA_SHORTCODE","DARAJA_PASSKEY","DARAJA_CALLBACK_TOKEN","DARAJA_ALLOWED_IPS"].every(k=>Boolean(process.env[k]?.trim()));
}

function baseUrl(): string {
  const mode = process.env.DARAJA_ENV || "sandbox";
  if (mode !== "sandbox") throw new Error("daraja_production_mode_not_enabled");
  return sandboxBase;
}

async function accessToken(): Promise<string> {
  const key = required("DARAJA_CONSUMER_KEY");
  const secret = required("DARAJA_CONSUMER_SECRET");
  const auth = Buffer.from(`${key}:${secret}`).toString("base64");
  const response = await fetch(`${baseUrl()}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}` }, signal: AbortSignal.timeout(12000)
  });
  const data = await response.json().catch(()=>({})) as any;
  if (!response.ok || typeof data.access_token !== "string") throw new Error("daraja_authentication_failed");
  return data.access_token;
}

export async function initiateDarajaStkPush(input: {
  orderId: string; amountMinor: bigint; phone: string; callbackUrl: string;
}): Promise<{ checkoutRequestId: string; merchantRequestId: string; customerMessage?: string }> {
  if (!darajaIsConfigured()) throw new Error("daraja_not_configured");
  const shortcode = required("DARAJA_SHORTCODE");
  const passkey = required("DARAJA_PASSKEY");
  const phone = normalizeKenyanPhone(input.phone);
  if (input.amountMinor <= 0n || input.amountMinor % 100n !== 0n) throw new Error("daraja_amount_must_be_whole_kes");
  const amount = (input.amountMinor / 100n).toString();
  const timestamp = new Intl.DateTimeFormat("en-GB", {
    timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"
  }).format(new Date()).replace(/[^0-9]/g,"");
  const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString("base64");
  const token = await accessToken();
  const response = await fetch(`${baseUrl()}/mpesa/stkpush/v1/processrequest`, {
    method:"POST",
    headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
    body:JSON.stringify({
      BusinessShortCode:shortcode,Password:password,Timestamp:timestamp,TransactionType:"CustomerPayBillOnline",
      Amount:Number(amount),PartyA:phone,PartyB:shortcode,PhoneNumber:phone,
      CallBackURL:input.callbackUrl,AccountReference:input.orderId.slice(0,12),
      TransactionDesc:"ONE MARKET order payment"
    }),
    signal:AbortSignal.timeout(20000)
  });
  const data = await response.json().catch(()=>({})) as any;
  if (!response.ok || String(data.ResponseCode) !== "0" || !data.CheckoutRequestID || !data.MerchantRequestID) {
    throw new Error("daraja_stk_push_rejected");
  }
  return {checkoutRequestId:String(data.CheckoutRequestID),merchantRequestId:String(data.MerchantRequestID),customerMessage:typeof data.CustomerMessage==="string"?data.CustomerMessage:undefined};
}

export function darajaCallbackTokenMatches(candidate: string): boolean {
  const expected = process.env.DARAJA_CALLBACK_TOKEN || "";
  if (!expected || candidate.length !== expected.length) return false;
  const a=createHash("sha256").update(candidate).digest(); const b=createHash("sha256").update(expected).digest(); return timingSafeEqual(a,b);
}

export function darajaSourceIpAllowed(ip: string | undefined): boolean {
  const allowed = (process.env.DARAJA_ALLOWED_IPS || "").split(",").map(x=>x.trim()).filter(Boolean);
  const normalized = (ip || "").replace(/^::ffff:/,"");
  return allowed.length > 0 && allowed.includes(normalized);
}
