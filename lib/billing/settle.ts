import { Prisma, type SasPayPayment } from "@prisma/client";

import { prisma } from "@/lib/database/prisma";
import { addOneMonth, getBillingPlan, sameAmount } from "@/lib/billing/plans";
import { getCheckoutStatus, verifyPayment } from "@/lib/billing/saspay-client";

export type SettleResult =
  | { outcome: "activated"; planName: string }
  | { outcome: "already_processed" }
  | { outcome: "rejected"; reason: string }
  | { outcome: "not_success" };

async function reject(paymentId: string, reason: string): Promise<SettleResult> {
  await prisma.sasPayPayment.updateMany({
    where: { id: paymentId, status: "PENDING" },
    data: { status: "REJECTED", metadata: { rejectedReason: reason } },
  });

  console.error("[SasPay] Payment rejected", { paymentId, reason });

  return { outcome: "rejected", reason };
}

/**
 * Vérifie la transaction auprès de SasPay puis active l'abonnement, une seule fois.
 * Utilisée par le webhook ET par la synchronisation après retour du client.
 */
export async function settleTransaction(
  payment: SasPayPayment,
  transactionId: string
): Promise<SettleResult> {
  if (payment.status === "PAID") return { outcome: "already_processed" };

  // Source de vérité : la transaction relue chez SasPay (pas le corps du webhook).
  const verified = await verifyPayment(transactionId);

  if (verified.status?.toUpperCase() !== "SUCCESS") return { outcome: "not_success" };

  if (verified.id && verified.id !== transactionId) {
    return reject(payment.id, "transaction_id_mismatch");
  }

  const plan = getBillingPlan(payment.planName);

  if (!plan || plan.priceXof !== payment.amount) return reject(payment.id, "plan_mismatch");

  if (verified.currency?.toUpperCase() !== payment.currency) {
    return reject(payment.id, "currency_mismatch");
  }

  if (!sameAmount(verified.requestedAmount, payment.amount)) {
    return reject(payment.id, "amount_mismatch");
  }

  const now = new Date();

  try {
    return await prisma.$transaction(async (db): Promise<SettleResult> => {
      // Verrou d'idempotence : une seule exécution peut passer PENDING -> PAID.
      const claimed = await db.sasPayPayment.updateMany({
        where: { id: payment.id, status: "PENDING" },
        data: {
          status: "PAID",
          transactionId,
          transactionReference: verified.reference,
          chargedAmount: verified.debitedAmount,
          paidAt: now,
        },
      });

      if (claimed.count === 0) return { outcome: "already_processed" };

      const active = await db.chariowSubscription.findMany({
        where: { organizationId: payment.organizationId, status: "ACTIVE" },
      });

      const stillValid = active.filter((s) => !s.expiresAt || s.expiresAt > now);

      // Renouvellement de la même offre : la période s'ajoute à la fin de la période en cours.
      const samePlan = stillValid
        .filter((s) => s.planName === plan.name && s.expiresAt)
        .sort((a, b) => (b.expiresAt?.getTime() ?? 0) - (a.expiresAt?.getTime() ?? 0))[0];

      const startsAt = samePlan?.expiresAt ?? now;

      // Changement d'offre : l'ancienne offre payante est clôturée pour éviter un double droit.
      const otherIds = stillValid.filter((s) => s.planName !== plan.name).map((s) => s.id);

      if (otherIds.length > 0) {
        await db.chariowSubscription.updateMany({
          where: { id: { in: otherIds } },
          data: { status: "CANCELLED" },
        });
      }

      const subscription = await db.chariowSubscription.create({
        data: {
          organizationId: payment.organizationId,
          externalId: `saspay:${transactionId}`,
          productId: plan.name,
          planName: plan.name,
          status: "ACTIVE",
          startedAt: startsAt,
          expiresAt: addOneMonth(startsAt),
          metadata: { provider: "saspay", paymentId: payment.id, reference: payment.reference },
        },
      });

      await db.sasPayPayment.update({
        where: { id: payment.id },
        data: { subscriptionId: subscription.id },
      });

      return { outcome: "activated", planName: plan.name };
    });
  } catch (error) {
    // Contrainte d'unicité : cette transaction a déjà servi pour un autre paiement.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { outcome: "already_processed" };
    }

    throw error;
  }
}

const CANDIDATE_WINDOW_MS = 3 * 60 * 60 * 1000;

/**
 * Retrouve le paiement NL Agent correspondant à une transaction SasPay.
 * Le webhook documenté ne contient ni metadata ni identifiant de session : on interroge
 * donc le statut de nos sessions en attente (transaction_id) auprès de SasPay.
 */
export async function findPaymentForTransaction(transactionId: string) {
  const known = await prisma.sasPayPayment.findUnique({ where: { transactionId } });

  if (known) return { payment: known, pendingCount: 0 };

  const pending = await prisma.sasPayPayment.findMany({
    where: {
      status: "PENDING",
      checkoutSessionId: { not: null },
      createdAt: { gte: new Date(Date.now() - CANDIDATE_WINDOW_MS) },
    },
    orderBy: { createdAt: "desc" },
    take: 25,
  });

  const checks = await Promise.all(
    pending.map(async (candidate) => {
      try {
        const status = await getCheckoutStatus(candidate.checkoutSessionId as string);
        return status.transactionId === transactionId ? candidate : null;
      } catch {
        return null;
      }
    })
  );

  return { payment: checks.find((c) => c !== null) ?? null, pendingCount: pending.length };
}
