import { createHmac, timingSafeEqual } from "crypto";

/**
 * Vérification de la signature des webhooks SasPay (documentation officielle) :
 * - en-tête X-Webhook-Signature : HMAC-SHA256 en hexadécimal minuscule ;
 * - chaîne signée : `${X-Webhook-Timestamp}.${corps brut}` ;
 * - X-Webhook-Timestamp : secondes Unix, tolérance de 5 minutes ;
 * - comparaison en temps constant.
 */

export const WEBHOOK_TOLERANCE_SECONDS = 300;

export type SignatureCheck =
  | { ok: true }
  | { ok: false; reason: "missing" | "bad_timestamp" | "stale" | "mismatch" };

export function computeSignature(secret: string, timestamp: string, rawBody: string) {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
}

export function verifyWebhookSignature(input: {
  rawBody: string;
  signature: string | null;
  timestamp: string | null;
  secret: string;
  nowMs?: number;
}): SignatureCheck {
  const { rawBody, secret } = input;
  const signature = input.signature?.trim().toLowerCase() ?? "";
  const timestamp = input.timestamp?.trim() ?? "";

  if (!signature || !timestamp || !secret) return { ok: false, reason: "missing" };

  if (!/^\d{9,12}$/.test(timestamp)) return { ok: false, reason: "bad_timestamp" };

  const nowSeconds = (input.nowMs ?? Date.now()) / 1000;

  if (Math.abs(nowSeconds - Number(timestamp)) > WEBHOOK_TOLERANCE_SECONDS) {
    return { ok: false, reason: "stale" };
  }

  const expected = Buffer.from(computeSignature(secret, timestamp, rawBody), "utf8");
  const received = Buffer.from(signature, "utf8");

  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return { ok: false, reason: "mismatch" };
  }

  return { ok: true };
}
