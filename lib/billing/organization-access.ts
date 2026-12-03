import { prisma } from "@/lib/database/prisma";
import { computeAccess, type Access } from "@/lib/billing/access-rules";

/** Droit d'accès d'une organisation, calculé côté serveur à partir de ses abonnements. */
export async function getOrganizationAccess(organizationId: string): Promise<Access> {
  const exempt = (process.env.BILLING_EXEMPT_ORG_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  if (exempt.includes(organizationId)) {
    return { allowed: true, reason: "active", planName: null, expiresAt: null };
  }

  const subscriptions = await prisma.chariowSubscription.findMany({
    where: { organizationId },
    select: { status: true, planName: true, expiresAt: true },
  });

  return computeAccess(subscriptions);
}

/** Les administrateurs de la plateforme ne sont pas bloqués par l'abonnement de leur organisation. */
export async function isBillingBypassUser(session: { userId: string; role: string }) {
  if (session.role === "PLATFORM_ADMIN") return true;

  const emails = (process.env.PLATFORM_ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  if (emails.length === 0) return false;

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { email: true },
  });

  return Boolean(user && emails.includes(user.email.toLowerCase()));
}

export const SUBSCRIPTION_REQUIRED_MESSAGE =
  "Votre essai ou votre abonnement est terminé. Choisissez une offre pour continuer à utiliser votre agent.";
