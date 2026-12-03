/**
 * Offres NL Agent et prix. Source unique : le montant demandé à SasPay est
 * toujours calculé ici, jamais reçu du navigateur.
 */

export const PLAN_CURRENCY = "XOF";

export const BILLING_PLANS = [
  { name: "Starter", priceXof: 5000 },
  { name: "Pro", priceXof: 10000 },
  { name: "Business", priceXof: 25000 },
] as const;

export type BillingPlanName = (typeof BILLING_PLANS)[number]["name"];

export function getBillingPlan(name: unknown) {
  if (typeof name !== "string") return null;

  return BILLING_PLANS.find((plan) => plan.name === name.trim()) ?? null;
}

/** Montant au format décimal attendu par SasPay, ex. "5000.00". */
export function toAmountString(priceXof: number) {
  return priceXof.toFixed(2);
}

/** Compare un montant reçu (chaîne ou nombre) à un montant attendu, au centime près. */
export function sameAmount(received: unknown, expectedXof: number) {
  const value =
    typeof received === "number" ? received : typeof received === "string" ? Number(received) : NaN;

  if (!Number.isFinite(value)) return false;

  return Math.round(value * 100) === Math.round(expectedXof * 100);
}

/** Ajoute un mois calendaire (le 31 janvier + 1 mois = 28 ou 29 février). */
export function addOneMonth(from: Date) {
  const result = new Date(from.getTime());
  const day = result.getUTCDate();

  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + 1);

  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)
  ).getUTCDate();

  result.setUTCDate(Math.min(day, lastDay));

  return result;
}
