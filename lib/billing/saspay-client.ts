/**
 * Client serveur de l'API SasPay (https://docs.saspay.me).
 * La clé secrète SASPAY_API_KEY ne quitte jamais le serveur et n'est jamais journalisée.
 */

const DEFAULT_BASE = "https://api.saspay.me/api/v1";
const TIMEOUT_MS = 8000;

export class SasPayError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(code: string, status = 0) {
    super(`SasPay error: ${code}`);
    this.name = "SasPayError";
    this.code = code;
    this.status = status;
  }
}

export function isSasPayConfigured() {
  return Boolean(process.env.SASPAY_API_KEY);
}

async function call(path: string, init: { method: "GET" | "POST"; body?: unknown }) {
  const key = process.env.SASPAY_API_KEY;

  if (!key) throw new SasPayError("not_configured");

  const base = (process.env.SASPAY_API_BASE || DEFAULT_BASE).replace(/\/+$/, "");

  let response: Response;

  try {
    response = await fetch(`${base}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new SasPayError("network");
  }

  let json: unknown = null;

  try {
    json = await response.json();
  } catch {
    /* corps vide ou non JSON */
  }

  if (!response.ok) {
    const code =
      typeof json === "object" && json !== null
        ? String((json as { error?: { code?: unknown } }).error?.code ?? "http_error")
        : "http_error";

    throw new SasPayError(code.slice(0, 60), response.status);
  }

  // Enveloppe documentée : { success, data | error, code }. On accepte aussi un corps direct.
  if (typeof json === "object" && json !== null && "data" in json) {
    return (json as { data: unknown }).data;
  }

  return json;
}

function field(source: unknown, name: string): unknown {
  return typeof source === "object" && source !== null
    ? (source as Record<string, unknown>)[name]
    : undefined;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value ? value : typeof value === "number" ? String(value) : null;
}

export type CheckoutSession = { id: string; slug: string | null; checkoutUrl: string };

export async function createCheckoutSession(input: {
  amount: string;
  currency: string;
  customerEmail: string;
  customerName: string;
  description: string;
  returnUrl: string;
  expiresAt: Date;
  metadata: Record<string, string>;
}): Promise<CheckoutSession> {
  const data = await call("/checkout-sessions/", {
    method: "POST",
    body: {
      amount: input.amount,
      currency: input.currency,
      customer_email: input.customerEmail,
      customer_name: input.customerName,
      description: input.description,
      return_url: input.returnUrl,
      expires_at: input.expiresAt.toISOString(),
      metadata: input.metadata,
      // Le client paie le prix + les frais SasPay (ignoré si l'option du compte n'est pas activée).
      fee_charge_mode: "ADD_ON",
    },
  });

  const id = str(field(data, "id"));
  const checkoutUrl = str(field(data, "checkout_url"));

  if (!id || !checkoutUrl || !/^https:\/\//.test(checkoutUrl)) {
    throw new SasPayError("invalid_response");
  }

  return { id, slug: str(field(data, "slug")), checkoutUrl };
}

export type CheckoutStatus = {
  status: string | null;
  transactionId: string | null;
  transactionStatus: string | null;
};

export async function getCheckoutStatus(sessionId: string): Promise<CheckoutStatus> {
  const data = await call(`/checkout-sessions/${encodeURIComponent(sessionId)}/status/`, {
    method: "GET",
  });

  return {
    status: str(field(data, "status")),
    transactionId: str(field(data, "transaction_id")),
    transactionStatus: str(field(data, "transaction_status")),
  };
}

export type VerifiedPayment = {
  id: string | null;
  reference: string | null;
  status: string | null;
  requestedAmount: string | null;
  debitedAmount: string | null;
  currency: string | null;
};

/** Relit la transaction directement chez SasPay : source de vérité, jamais le corps du webhook. */
export async function verifyPayment(transactionId: string): Promise<VerifiedPayment> {
  const data = await call(`/payments/${encodeURIComponent(transactionId)}/verify/`, {
    method: "GET",
  });

  return {
    id: str(field(data, "id")),
    reference: str(field(data, "reference")),
    status: str(field(data, "status")),
    requestedAmount: str(field(data, "requested_amount")),
    debitedAmount: str(field(data, "debited_amount")),
    currency: str(field(data, "currency")),
  };
}
