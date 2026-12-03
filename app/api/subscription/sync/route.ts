import { NextResponse } from "next/server";

import { getAuthenticatedSession } from "@/lib/auth/guard";
import { getOrganizationAccess } from "@/lib/billing/organization-access";
import { getCheckoutStatus } from "@/lib/billing/saspay-client";
import { settleTransaction } from "@/lib/billing/settle";
import { prisma } from "@/lib/database/prisma";
import { rateLimit } from "@/lib/security/rate-limit";

/**
 * POST /api/subscription/sync
 *
 * Appelée au retour du client après paiement (et par le bouton « Vérifier mon paiement »).
 * Interroge SasPay pour les paiements en attente de SON organisation et active l'abonnement
 * si le paiement est confirmé. Passe par la même fonction que le webhook : aucun risque de
 * double activation. Le navigateur ne transmet aucun statut.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const session = await getAuthenticatedSession();

    if (!session) {
      return NextResponse.json({ error: "Vous devez être connecté." }, { status: 401 });
    }

    const limit = rateLimit(`sync:${session.userId}`, 10, 60_000);

    if (!limit.ok) {
      return NextResponse.json(
        { error: "Trop de vérifications. Réessayez dans un instant." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }

    const now = new Date();

    const pending = await prisma.sasPayPayment.findMany({
      where: {
        organizationId: session.organizationId,
        status: "PENDING",
        checkoutSessionId: { not: null },
        createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000) },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    let activated = false;

    for (const payment of pending) {
      try {
        const status = await getCheckoutStatus(payment.checkoutSessionId as string);

        if (status.transactionId && status.transactionStatus?.toUpperCase() === "SUCCESS") {
          const result = await settleTransaction(payment, status.transactionId);
          if (result.outcome === "activated") activated = true;
        } else if (payment.sessionExpiresAt && payment.sessionExpiresAt < new Date(now.getTime() - 5 * 60_000)) {
          await prisma.sasPayPayment.updateMany({
            where: { id: payment.id, status: "PENDING" },
            data: { status: "EXPIRED" },
          });
        }
      } catch (error) {
        console.error("[SasPay] Sync failed for one payment.", {
          paymentId: payment.id,
          name: error instanceof Error ? error.name : "unknown",
        });
      }
    }

    const access = await getOrganizationAccess(session.organizationId);

    return NextResponse.json({ activated, access: { ...access, expiresAt: access.expiresAt?.toISOString() ?? null } });
  } catch (error) {
    console.error("Sync error:", error);

    return NextResponse.json({ error: "Une erreur est survenue. Réessayez." }, { status: 500 });
  }
}
