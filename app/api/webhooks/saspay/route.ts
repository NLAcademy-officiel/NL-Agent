import { NextResponse } from "next/server";

import { parseWebhook } from "@/lib/billing/saspay-payload";
import { verifyWebhookSignature } from "@/lib/billing/saspay-signature";
import { findPaymentForTransaction, settleTransaction } from "@/lib/billing/settle";

/**
 * Webhook SasPay (https://docs.saspay.me/api-reference/webhooks).
 *
 * Sécurité :
 *  1. signature HMAC-SHA256 calculée sur `${X-Webhook-Timestamp}.${corps brut}` (secret
 *     SASPAY_WEBHOOK_SECRET), comparaison en temps constant ;
 *  2. timestamp à moins de 5 minutes (anti-rejeu) ;
 *  3. la transaction est relue chez SasPay (montant, devise, statut) avant toute activation ;
 *  4. idempotence : verrou PENDING -> PAID et identifiant de transaction unique en base.
 *
 * Réponses : 2xx = reçu (traité ou volontairement ignoré) ; 401 = signature invalide ;
 * 5xx = à rejouer (SasPay retente 5 fois).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 64 * 1024;
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  return NextResponse.json(
    { ok: true, service: "NL-Agent SasPay webhook", status: "ready" },
    { status: 200, headers: NO_STORE }
  );
}

export async function HEAD() {
  return new Response(null, { status: 200, headers: { ...NO_STORE, "X-Webhook-Status": "ready" } });
}

export async function POST(request: Request) {
  const secret = process.env.SASPAY_WEBHOOK_SECRET;

  if (!secret) {
    console.error("[SasPay webhook] SASPAY_WEBHOOK_SECRET is not configured.");
    return NextResponse.json({ ok: false, error: "Webhook not configured." }, { status: 503, headers: NO_STORE });
  }

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "Payload too large." }, { status: 413, headers: NO_STORE });
  }

  // Corps BRUT : la signature porte sur les octets reçus, pas sur un JSON reconstruit.
  let rawBody: string;

  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ ok: false, error: "Unreadable body." }, { status: 400, headers: NO_STORE });
  }

  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "Payload too large." }, { status: 413, headers: NO_STORE });
  }

  const signature = verifyWebhookSignature({
    rawBody,
    signature: request.headers.get("x-webhook-signature"),
    timestamp: request.headers.get("x-webhook-timestamp"),
    secret,
  });

  if (!signature.ok) {
    console.warn("[SasPay webhook] Signature check failed.", { reason: signature.reason });
    return NextResponse.json({ ok: false, error: "Invalid signature." }, { status: 401, headers: NO_STORE });
  }

  let payload: unknown;

  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400, headers: NO_STORE });
  }

  const parsed = parseWebhook(payload);

  if (parsed.kind === "invalid") {
    console.warn("[SasPay webhook] Invalid payload.", { reason: parsed.reason });
    return NextResponse.json({ ok: false, error: "Invalid payload." }, { status: 400, headers: NO_STORE });
  }

  if (parsed.kind === "ignored") {
    return NextResponse.json({ ok: true, processed: false, event: parsed.event }, { status: 200, headers: NO_STORE });
  }

  const { transactionId } = parsed.transaction;

  try {
    const { payment, pendingCount } = await findPaymentForTransaction(transactionId);

    if (!payment) {
      // Aucune session NL Agent ne correspond : paiement étranger à NL Agent (ignoré),
      // sauf si une session récente est en attente (SasPay n'a peut-être pas encore
      // mis son statut à jour) : on demande alors un nouvel essai.
      const recent = pendingCount > 0;

      console.info("[SasPay webhook] No matching NL Agent payment.", { retry: recent });

      return NextResponse.json(
        { ok: !recent, processed: false, reason: "no_matching_payment" },
        { status: recent ? 503 : 200, headers: NO_STORE }
      );
    }

    const result = await settleTransaction(payment, transactionId);

    console.info("[SasPay webhook] Processed.", { paymentId: payment.id, outcome: result.outcome });

    if (result.outcome === "not_success") {
      // SasPay ne confirme pas encore la transaction : à rejouer.
      return NextResponse.json({ ok: false, processed: false }, { status: 503, headers: NO_STORE });
    }

    return NextResponse.json(
      { ok: true, processed: result.outcome === "activated", outcome: result.outcome },
      { status: 200, headers: NO_STORE }
    );
  } catch (error) {
    console.error("[SasPay webhook] Processing error.", {
      name: error instanceof Error ? error.name : "unknown",
    });

    return NextResponse.json({ ok: false, error: "Processing error." }, { status: 500, headers: NO_STORE });
  }
}
