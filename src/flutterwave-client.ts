const base = "https://api.flutterwave.com/v3";
function requiredSecret(): string {
  const key = process.env.FLW_SECRET_KEY?.trim();
  if (!key) throw new Error("flutterwave_secret_not_configured");
  return key;
}
export function flutterwaveApiEnabled(): boolean {
  return process.env.PAYMENT_PROVIDER === "flutterwave" && Boolean(process.env.FLW_SECRET_KEY?.trim());
}
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${requiredSecret()}`, "Content-Type": "application/json", ...(init.headers || {}) },
    signal: AbortSignal.timeout(15000)
  });
  const body = await response.json().catch(() => ({})) as any;
  if (!response.ok || body.status === "error") throw new Error("flutterwave_api_request_failed");
  return body as T;
}
export async function initiateFlutterwaveRefund(input: {
  transactionId: string;
  amountMinor: bigint;
  refundId: string;
}): Promise<{ providerRefundId: string; providerRefundRef: string | null; status: string }> {
  const transactionId = Number(input.transactionId);
  if (!/^\d{1,10}$/.test(input.transactionId) || !Number.isSafeInteger(transactionId) || transactionId < 1 || transactionId > 2147483647) throw new Error("flutterwave_transaction_id_invalid");
  if (input.amountMinor < 1000n || input.amountMinor % 100n !== 0n || input.amountMinor / 100n > 2147483647n) throw new Error("flutterwave_refund_amount_out_of_range");
  const amount = Number(input.amountMinor / 100n);
  const result = await request<any>(`/transactions/${encodeURIComponent(input.transactionId)}/refund`, {
    method: "POST",
    body: JSON.stringify({ amount, comments: `ONE MARKET refund ${input.refundId}`, callbackurl: `${process.env.APP_ORIGIN}/api/payments/webhooks/flutterwave` })
  });
  const id = result?.data?.id;
  if (id === undefined || id === null || !["success", "successful"].includes(String(result?.status).toLowerCase())) {
    throw new Error("flutterwave_refund_not_accepted");
  }
  return { providerRefundId: String(id), providerRefundRef: typeof result.data.flw_ref === "string" ? result.data.flw_ref : null, status: String(result.data.status || "processing") };
}
export async function listFlutterwaveSettlements(from: string, to: string, page = 1): Promise<any> {
  const params = new URLSearchParams({ from, to, page: String(page) });
  const result = await request<any>(`/settlements?${params.toString()}`, { method: "GET" });
  return result;
}

export async function fetchFlutterwaveRefund(refundId: string): Promise<any> {
  const numericId = Number(refundId);
  if (!/^\d{1,10}$/.test(refundId) || !Number.isSafeInteger(numericId) || numericId < 1 || numericId > 2147483647) throw new Error("flutterwave_refund_id_invalid");
  const result = await request<any>(`/refunds/${encodeURIComponent(refundId)}`, { method: "GET" });
  return result?.data;
}
