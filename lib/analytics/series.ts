/** Séries journalières (logique pure) : jours en UTC, identiques à l'heure d'Abidjan (UTC+0). */

export type DayPoint = { day: string; label: string; value: number };

export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Les `count` derniers jours, du plus ancien à aujourd'hui. */
export function lastDays(count: number, now: Date): string[] {
  const days: string[] = [];

  for (let i = count - 1; i >= 0; i--) {
    days.push(dayKey(new Date(now.getTime() - i * 86_400_000)));
  }

  return days;
}

function labelOf(day: string): string {
  const [, month, date] = day.split("-");
  return `${date}/${month}`;
}

/** Compte, pour chaque jour, le nombre de dates tombant ce jour-là. */
export function countPerDay(dates: Date[], days: string[]): DayPoint[] {
  const counts = new Map<string, number>(days.map((d) => [d, 0]));

  for (const date of dates) {
    const key = dayKey(date);
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return days.map((day) => ({ day, label: labelOf(day), value: counts.get(day) ?? 0 }));
}

/** Additionne des montants par jour. */
export function sumPerDay(items: { date: Date; amount: number }[], days: string[]): DayPoint[] {
  const sums = new Map<string, number>(days.map((d) => [d, 0]));

  for (const { date, amount } of items) {
    const key = dayKey(date);
    if (sums.has(key)) sums.set(key, (sums.get(key) ?? 0) + amount);
  }

  return days.map((day) => ({ day, label: labelOf(day), value: sums.get(day) ?? 0 }));
}

/** Transforme des lignes SQL {d, n} en série complète (zéro les jours sans données). */
export function fillSeries(rows: { d: string; n: number }[], days: string[]): DayPoint[] {
  const map = new Map(rows.map((r) => [r.d, r.n]));
  return days.map((day) => ({ day, label: labelOf(day), value: map.get(day) ?? 0 }));
}

export function total(points: DayPoint[]): number {
  return points.reduce((sum, p) => sum + p.value, 0);
}
