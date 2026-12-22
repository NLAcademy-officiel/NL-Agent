/**
 * Ventes réalisées AVANT la mise en place de SasPay, saisies manuellement
 * d'après les indications du propriétaire. Aucune date connue : elles ne sont
 * comptées que dans le total, jamais dans les jours.
 *
 * Montants lus comme « prix unitaire » : 4 × Pro à 44 900 F et 3 × Starter à 9 900 F.
 */
export const LEGACY_SALES = [
  { plan: "Pro", count: 4, unitPrice: 44_900 },
  { plan: "Starter", count: 3, unitPrice: 9_900 },
] as const;

export function legacySummary() {
  const subscriptions = LEGACY_SALES.reduce((sum, s) => sum + s.count, 0);
  const revenue = LEGACY_SALES.reduce((sum, s) => sum + s.count * s.unitPrice, 0);

  return { subscriptions, revenue, lines: LEGACY_SALES };
}
