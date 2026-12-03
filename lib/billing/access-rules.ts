/**
 * Règle d'accès selon les abonnements d'une organisation (pure, sans base de données).
 *
 * - ACTIVE non expiré : accès (offre payante) ;
 * - TRIAL non expiré : accès (essai) ;
 * - sinon : « expired » si l'organisation a déjà eu un abonnement, « none » sinon.
 */

export type SubscriptionLike = {
  status: string;
  planName: string | null;
  expiresAt: Date | null;
};

export type Access = {
  allowed: boolean;
  reason: "active" | "trial" | "expired" | "none";
  planName: string | null;
  expiresAt: Date | null;
};

function isValid(subscription: SubscriptionLike, now: Date) {
  if (subscription.status === "ACTIVE") {
    return !subscription.expiresAt || subscription.expiresAt > now;
  }

  if (subscription.status === "TRIAL") {
    return Boolean(subscription.expiresAt) && (subscription.expiresAt as Date) > now;
  }

  return false;
}

function time(date: Date | null) {
  return date ? date.getTime() : Number.MAX_SAFE_INTEGER;
}

export function computeAccess(subscriptions: SubscriptionLike[], now: Date = new Date()): Access {
  const valid = subscriptions.filter((s) => isValid(s, now));

  if (valid.length > 0) {
    const paid = valid.filter((s) => s.status === "ACTIVE");
    const pool = paid.length > 0 ? paid : valid;
    const best = [...pool].sort((a, b) => time(b.expiresAt) - time(a.expiresAt))[0];

    if (best) {
      return {
        allowed: true,
        reason: best.status === "ACTIVE" ? "active" : "trial",
        planName: best.planName,
        expiresAt: best.expiresAt,
      };
    }
  }

  return {
    allowed: false,
    reason: subscriptions.length > 0 ? "expired" : "none",
    planName: null,
    expiresAt: null,
  };
}
