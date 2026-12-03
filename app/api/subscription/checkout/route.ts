import { randomBytes } from "crypto";
import { NextResponse } from "next/server";

import { getAuthenticatedSession } from "@/lib/auth/guard";
import { PLAN_CURRENCY, getBillingPlan, toAmountString } from "@/lib/billing/plans";
import { createCheckoutSession, isSasPayConfigured } from "@/lib/billing/saspay-client";
import { prisma } from "@/lib/database/prisma";
import { rateLimit } from "@/lib/security/rate-limit";

/**
 * POST /api/subscription/checkout { planName }
 *
 * Crée côté serveur une session de paiement SasPay liée à l'organisation et à l'offre,
 * puis renvoie l'adresse de paiement. Le montant vient du serveur, jamais du navigateur.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SESSION_MINUTES = 60;
const REUSE_MINUTES = 20;

export async function POST(request: Request) {
  try {
    const session = await getAuthenticatedSession();

    if (!session) {
      return NextResponse.json({ error: "Vous devez être connecté." }, { status: 401 });
    }

    if (session.role === "MEMBER") {
      return NextResponse.json(
        { error: "Seul un administrateur de l'organisation peut souscrire un abonnement." },
        { status: 403 }
      );
    }

    const limit = rateLimit(`checkout:${session.userId}`, 5, 60_000);

    if (!limit.ok) {
      return NextResponse.json(
        { error: "Trop de tentatives. Réessayez dans un instant." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }

    if (!isSasPayConfigured()) {
      return NextResponse.json(
        { error: "Le paiement n'est pas disponible pour le moment. Contactez le support." },
        { status: 503 }
      );
    }

    let body: { planName?: unknown };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }

    const plan = getBillingPlan(body.planName);

    if (!plan) {
      return NextResponse.json({ error: "L'offre sélectionnée est invalide." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { email: true, name: true, organization: { select: { name: true } } },
    });

    if (!user) {
      return NextResponse.json({ error: "Compte introuvable." }, { status: 401 });
    }

    // SasPay ne gère pas d'Idempotency-Key : on réutilise une session récente et encore valable.
    const now = new Date();
    const reusable = await prisma.sasPayPayment.findFirst({
      where: {
        organizationId: session.organizationId,
        planName: plan.name,
        status: "PENDING",
        checkoutUrl: { not: null },
        createdAt: { gte: new Date(now.getTime() - REUSE_MINUTES * 60_000) },
        sessionExpiresAt: { gt: now },
      },
      orderBy: { createdAt: "desc" },
    });

    if (reusable?.checkoutUrl) {
      return NextResponse.json({ checkoutUrl: reusable.checkoutUrl, reference: reusable.reference });
    }

    // Référence unique générée côté serveur AVANT la redirection du client.
    const reference = `NLA-${randomBytes(8).toString("hex").toUpperCase()}`;
    const expiresAt = new Date(now.getTime() + SESSION_MINUTES * 60_000);

    const payment = await prisma.sasPayPayment.create({
      data: {
        reference,
        organizationId: session.organizationId,
        planName: plan.name,
        amount: plan.priceXof,
        currency: PLAN_CURRENCY,
        sessionExpiresAt: expiresAt,
      },
    });

    const baseUrl = (process.env.APP_URL || new URL(request.url).origin).replace(/\/+$/, "");

    try {
      const checkout = await createCheckoutSession({
        amount: toAmountString(plan.priceXof),
        currency: PLAN_CURRENCY,
        customerEmail: user.email,
        customerName: user.name?.trim() || user.organization.name || user.email.split("@")[0] || "Client",
        description: `NL Agent ${plan.name} - 1 mois (${reference})`,
        returnUrl: `${baseUrl}/dashboard/abonnement?paiement=retour`,
        expiresAt,
        metadata: { reference, organizationId: session.organizationId, plan: plan.name },
      });

      await prisma.sasPayPayment.update({
        where: { id: payment.id },
        data: {
          checkoutSessionId: checkout.id,
          checkoutSlug: checkout.slug,
          checkoutUrl: checkout.checkoutUrl,
        },
      });

      return NextResponse.json({ checkoutUrl: checkout.checkoutUrl, reference });
    } catch (error) {
      await prisma.sasPayPayment.update({ where: { id: payment.id }, data: { status: "FAILED" } });

      console.error("[SasPay] Checkout creation failed.", {
        code: error instanceof Error && "code" in error ? String((error as { code: unknown }).code) : "unknown",
      });

      return NextResponse.json(
        { error: "Impossible de lancer le paiement pour le moment. Réessayez dans quelques instants." },
        { status: 502 }
      );
    }
  } catch (error) {
    console.error("Checkout error:", error);

    return NextResponse.json({ error: "Une erreur est survenue. Réessayez." }, { status: 500 });
  }
}
