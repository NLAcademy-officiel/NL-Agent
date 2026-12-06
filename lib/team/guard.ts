import { NextResponse } from "next/server";

import { getAuthenticatedSession } from "@/lib/auth/guard";
import {
  SUBSCRIPTION_REQUIRED_MESSAGE,
  getOrganizationAccess,
  isBillingBypassUser,
} from "@/lib/billing/organization-access";
import { rateLimit } from "@/lib/security/rate-limit";

type Session = NonNullable<Awaited<ReturnType<typeof getAuthenticatedSession>>>;

/**
 * Authentifie l'utilisateur, applique la limite de requêtes et le contrôle
 * d'abonnement. Retourne soit la session, soit la réponse d'erreur à renvoyer.
 */
export async function guardTeam(options: {
  bucket: string;
  limit: number;
  /** Les lectures (historique) ne sont pas bloquées par l'abonnement. */
  requireSubscription: boolean;
}): Promise<{ session: Session } | { response: NextResponse }> {
  const session = await getAuthenticatedSession();

  if (!session) {
    return { response: NextResponse.json({ error: "Non authentifié." }, { status: 401 }) };
  }

  const limited = rateLimit(`team:${options.bucket}:${session.userId}`, options.limit, 60_000);

  if (!limited.ok) {
    return {
      response: NextResponse.json(
        { error: "Trop de requêtes. Réessayez dans un instant." },
        { status: 429, headers: { "Retry-After": String(limited.retryAfter) } }
      ),
    };
  }

  if (options.requireSubscription && !(await isBillingBypassUser(session))) {
    const access = await getOrganizationAccess(session.organizationId);

    if (!access.allowed) {
      return {
        response: NextResponse.json(
          { error: SUBSCRIPTION_REQUIRED_MESSAGE, code: "SUBSCRIPTION_REQUIRED", reason: access.reason },
          { status: 402 }
        ),
      };
    }
  }

  return { session };
}

export function canManageTeam(role: string) {
  return role === "OWNER" || role === "ADMIN" || role === "PLATFORM_ADMIN";
}
