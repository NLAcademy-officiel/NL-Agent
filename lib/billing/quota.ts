/**
 * Quotas d'utilisation par fenêtre de 2 heures (logique pure, sans dépendance).
 *
 * Chaque message consomme des « unités » : 1 pour un message texte, 3 s'il
 * contient une photo ou un fichier (plus coûteux à traiter). Le quota se
 * réinitialise 2 h après le premier message de la fenêtre ; l'heure exacte est
 * renvoyée au navigateur, qui l'affiche à l'heure locale de l'utilisateur.
 */

export const QUOTA_WINDOW_MS = 2 * 60 * 60 * 1000;

export type QuotaTier = "visitor" | "Starter" | "Pro" | "Business" | "unlimited";

/** Unités par fenêtre de 2 h. Valeurs à ajuster selon les offres. */
export const QUOTA_UNITS: Record<Exclude<QuotaTier, "unlimited">, number> = {
  visitor: 20,
  Starter: 60,
  Pro: 200,
  Business: 600,
};

export const TIER_LABEL: Record<QuotaTier, string> = {
  visitor: "gratuite",
  Starter: "Starter",
  Pro: "Pro",
  Business: "Business",
  unlimited: "illimitée",
};

export function tierForAccess(
  access: { allowed: boolean; planName: string | null },
  bypass: boolean
): QuotaTier {
  if (bypass) return "unlimited";
  if (!access.allowed) return "visitor";
  if (access.planName === "Starter" || access.planName === "Pro" || access.planName === "Business") {
    return access.planName;
  }
  return "Starter";
}

export function limitFor(tier: QuotaTier): number {
  return tier === "unlimited" ? Number.POSITIVE_INFINITY : QUOTA_UNITS[tier];
}

export function unitsForRequest(input: { hasAttachments: boolean }): number {
  return input.hasAttachments ? 3 : 1;
}

export type QuotaWindow = { start: number; used: number };

export type QuotaDecision = {
  allowed: boolean;
  window: QuotaWindow;
  remaining: number;
  resetAt: number;
};

/** Décide si une requête de `units` unités passe, et renvoie la nouvelle fenêtre. */
export function evaluateWindow(
  current: QuotaWindow | null,
  now: number,
  units: number,
  limit: number
): QuotaDecision {
  const window: QuotaWindow =
    current && now < current.start + QUOTA_WINDOW_MS && now >= current.start
      ? { ...current }
      : { start: now, used: 0 };

  const resetAt = window.start + QUOTA_WINDOW_MS;

  if (window.used + units <= limit) {
    window.used += units;
    return { allowed: true, window, remaining: Math.max(0, limit - window.used), resetAt };
  }

  return { allowed: false, window, remaining: Math.max(0, limit - window.used), resetAt };
}

export const QUOTA_REACHED_CODE = "QUOTA_REACHED";
