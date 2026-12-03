import assert from "node:assert/strict";
import { test } from "node:test";

import { computeAccess } from "../lib/billing/access-rules.ts";
import { addOneMonth, getBillingPlan, sameAmount, toAmountString } from "../lib/billing/plans.ts";
import { parseWebhook } from "../lib/billing/saspay-payload.ts";
import { computeSignature, verifyWebhookSignature } from "../lib/billing/saspay-signature.ts";

const SECRET = "whsec_test_secret";
const NOW = Date.UTC(2026, 11, 3, 12, 0, 0);
const ts = (offsetSeconds = 0) => String(Math.floor(NOW / 1000) + offsetSeconds);
const body = JSON.stringify({ event: "transaction.success", data: { id: "tx-1", status: "SUCCESS" } });

/* ---------------- Signature ---------------- */

test("signature valide acceptée", () => {
  const timestamp = ts();
  const signature = computeSignature(SECRET, timestamp, body);

  assert.deepEqual(
    verifyWebhookSignature({ rawBody: body, signature, timestamp, secret: SECRET, nowMs: NOW }),
    { ok: true }
  );
});

test("la signature se calcule sur `${timestamp}.${corps brut}` (vecteur indépendant)", () => {
  // Valeur calculée avec une autre implémentation (Python hmac/hashlib).
  assert.equal(
    computeSignature("k", "1700000000", "{}"),
    "c6ef4734033cee2367414a0939385eca0397754aa7a59716da7463a9298b5146"
  );
  assert.notEqual(computeSignature("k", "1700000000", "{}"), computeSignature("k", "1700000001", "{}"));
});

test("corps modifié refusé", () => {
  const timestamp = ts();
  const signature = computeSignature(SECRET, timestamp, body);
  const tampered = body.replace("tx-1", "tx-2");

  const result = verifyWebhookSignature({ rawBody: tampered, signature, timestamp, secret: SECRET, nowMs: NOW });
  assert.deepEqual(result, { ok: false, reason: "mismatch" });
});

test("mauvais secret refusé", () => {
  const timestamp = ts();
  const signature = computeSignature("autre_secret", timestamp, body);

  const result = verifyWebhookSignature({ rawBody: body, signature, timestamp, secret: SECRET, nowMs: NOW });
  assert.deepEqual(result, { ok: false, reason: "mismatch" });
});

test("timestamp trop ancien ou trop dans le futur refusé (anti-rejeu)", () => {
  for (const offset of [-301, 301, -86_400]) {
    const timestamp = ts(offset);
    const signature = computeSignature(SECRET, timestamp, body);

    const result = verifyWebhookSignature({ rawBody: body, signature, timestamp, secret: SECRET, nowMs: NOW });
    assert.deepEqual(result, { ok: false, reason: "stale" }, `offset ${offset}`);
  }
});

test("timestamp à la limite des 5 minutes accepté", () => {
  const timestamp = ts(-300);
  const signature = computeSignature(SECRET, timestamp, body);

  assert.equal(
    verifyWebhookSignature({ rawBody: body, signature, timestamp, secret: SECRET, nowMs: NOW }).ok,
    true
  );
});

test("en-têtes absents ou timestamp invalide refusés", () => {
  const base = { rawBody: body, secret: SECRET, nowMs: NOW };

  assert.deepEqual(verifyWebhookSignature({ ...base, signature: null, timestamp: ts() }), { ok: false, reason: "missing" });
  assert.deepEqual(verifyWebhookSignature({ ...base, signature: "abc", timestamp: null }), { ok: false, reason: "missing" });
  assert.deepEqual(verifyWebhookSignature({ ...base, signature: "abc", timestamp: "hier" }), { ok: false, reason: "bad_timestamp" });
  assert.deepEqual(verifyWebhookSignature({ ...base, signature: "abc", timestamp: ts(), secret: "" }), { ok: false, reason: "missing" });
});

test("signature de longueur différente refusée sans erreur", () => {
  const result = verifyWebhookSignature({ rawBody: body, signature: "abcd", timestamp: ts(), secret: SECRET, nowMs: NOW });
  assert.deepEqual(result, { ok: false, reason: "mismatch" });
});

/* ---------------- Payload ---------------- */

test("transaction.success lue avec les champs confirmés", () => {
  const parsed = parseWebhook({
    event: "transaction.success",
    data: { id: "tx-9", reference: "TXN-1", status: "SUCCESS", amount: "5000.00", charged: "5125.00", currency: "XOF" },
  });

  assert.equal(parsed.kind, "transaction_success");

  if (parsed.kind === "transaction_success") {
    assert.equal(parsed.transaction.transactionId, "tx-9");
    assert.equal(parsed.transaction.amount, "5000.00");
    assert.equal(parsed.transaction.currency, "XOF");
  }
});

test("autres événements ignorés, payloads invalides rejetés", () => {
  assert.equal(parseWebhook({ event: "transaction.failed", data: { id: "x" } }).kind, "ignored");
  assert.equal(parseWebhook({ event: "webhook.test", data: {} }).kind, "ignored");
  assert.equal(parseWebhook(null).kind, "invalid");
  assert.equal(parseWebhook({ data: {} }).kind, "invalid");
  assert.equal(parseWebhook({ event: "transaction.success", data: { status: "SUCCESS" } }).kind, "invalid");
  assert.equal(parseWebhook({ event: "transaction.success", data: { id: "x", status: "PENDING" } }).kind, "invalid");
});

/* ---------------- Offres et montants ---------------- */

test("offres et prix", () => {
  assert.equal(getBillingPlan("Starter")?.priceXof, 5000);
  assert.equal(getBillingPlan(" Pro ")?.priceXof, 10000);
  assert.equal(getBillingPlan("Business")?.priceXof, 25000);
  assert.equal(getBillingPlan("Gratuit"), null);
  assert.equal(getBillingPlan(undefined), null);
  assert.equal(toAmountString(5000), "5000.00");
});

test("comparaison de montants au centime près", () => {
  assert.equal(sameAmount("5000.00", 5000), true);
  assert.equal(sameAmount(5000, 5000), true);
  assert.equal(sameAmount("5000", 5000), true);
  assert.equal(sameAmount("4999.99", 5000), false);
  assert.equal(sameAmount("5125.00", 5000), false);
  assert.equal(sameAmount("abc", 5000), false);
  assert.equal(sameAmount(null, 5000), false);
});

test("un mois calendaire, fin de mois comprise", () => {
  assert.equal(addOneMonth(new Date(Date.UTC(2026, 11, 3))).toISOString().slice(0, 10), "2027-01-03");
  assert.equal(addOneMonth(new Date(Date.UTC(2027, 0, 31))).toISOString().slice(0, 10), "2027-02-28");
  assert.equal(addOneMonth(new Date(Date.UTC(2028, 0, 31))).toISOString().slice(0, 10), "2028-02-29");
  assert.equal(addOneMonth(new Date(Date.UTC(2026, 11, 31))).toISOString().slice(0, 10), "2027-01-31");
});

/* ---------------- Accès ---------------- */

const now = new Date(NOW);
const future = new Date(NOW + 86_400_000);
const past = new Date(NOW - 86_400_000);

test("aucun abonnement : accès refusé (none)", () => {
  assert.deepEqual(computeAccess([], now), { allowed: false, reason: "none", planName: null, expiresAt: null });
});

test("essai valide : accès (trial)", () => {
  const access = computeAccess([{ status: "TRIAL", planName: "Starter", expiresAt: future }], now);
  assert.equal(access.allowed, true);
  assert.equal(access.reason, "trial");
});

test("essai expiré : refusé (expired)", () => {
  const access = computeAccess([{ status: "TRIAL", planName: "Starter", expiresAt: past }], now);
  assert.equal(access.allowed, false);
  assert.equal(access.reason, "expired");
});

test("essai sans date de fin : refusé", () => {
  assert.equal(computeAccess([{ status: "TRIAL", planName: "Starter", expiresAt: null }], now).allowed, false);
});

test("abonnement payant actif prioritaire sur l'essai", () => {
  const access = computeAccess(
    [
      { status: "TRIAL", planName: "Starter", expiresAt: future },
      { status: "ACTIVE", planName: "Pro", expiresAt: future },
    ],
    now
  );
  assert.equal(access.reason, "active");
  assert.equal(access.planName, "Pro");
});

test("abonnement ancien sans date (hérité) reste actif", () => {
  assert.equal(computeAccess([{ status: "ACTIVE", planName: "Pro", expiresAt: null }], now).allowed, true);
});

test("annulé, expiré ou impayé : refusé", () => {
  for (const status of ["CANCELLED", "EXPIRED", "PAST_DUE"]) {
    const access = computeAccess([{ status, planName: "Pro", expiresAt: future }], now);
    assert.equal(access.allowed, false, status);
    assert.equal(access.reason, "expired", status);
  }
});
