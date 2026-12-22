import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/database/prisma";
import { fillSeries, lastDays, type DayPoint } from "@/lib/analytics/series";

/**
 * Suivi des visites (table SiteVisit, créée à la demande, additive et idempotente).
 * Aucune adresse IP ni donnée personnelle : seulement un identifiant aléatoire
 * de navigateur, la page d'arrivée et le site d'origine.
 */

let ready: Promise<void> | null = null;

export function ensureVisitTable() {
  ready ??= (async () => {
    await prisma.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "SiteVisit" (
        "id" TEXT PRIMARY KEY,
        "visitorId" TEXT NOT NULL,
        "path" TEXT NOT NULL,
        "referrer" TEXT,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
      )`
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "SiteVisit_createdAt_idx" ON "SiteVisit"("createdAt")`
    );
  })().catch((error) => {
    ready = null;
    throw error;
  });

  return ready;
}

export async function recordVisit(input: { visitorId: string; path: string; referrer: string | null }) {
  await ensureVisitTable();
  await prisma.$executeRaw`
    INSERT INTO "SiteVisit" ("id", "visitorId", "path", "referrer")
    VALUES (${randomUUID()}, ${input.visitorId}, ${input.path}, ${input.referrer})
  `;
}

export type VisitStats = {
  ok: boolean;
  todayVisitors: number;
  last7Visitors: number;
  totalVisitors: number;
  totalVisits: number;
  dailyVisitors: DayPoint[];
};

export async function getVisitStats(now = new Date()): Promise<VisitStats> {
  const days = lastDays(7, now);
  const since = new Date(`${days[0]}T00:00:00.000Z`);

  try {
    await ensureVisitTable();

    const [totals, daily, week] = await Promise.all([
      prisma.$queryRaw<{ visits: number; visitors: number }[]>`
        SELECT count(*)::int AS visits, count(DISTINCT "visitorId")::int AS visitors FROM "SiteVisit"`,
      prisma.$queryRaw<{ d: string; n: number }[]>`
        SELECT to_char("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS d, count(DISTINCT "visitorId")::int AS n
        FROM "SiteVisit" WHERE "createdAt" >= ${since} GROUP BY 1`,
      prisma.$queryRaw<{ visitors: number }[]>`
        SELECT count(DISTINCT "visitorId")::int AS visitors FROM "SiteVisit" WHERE "createdAt" >= ${since}`,
    ]);

    const dailyVisitors = fillSeries(daily, days);

    return {
      ok: true,
      todayVisitors: dailyVisitors[dailyVisitors.length - 1]?.value ?? 0,
      last7Visitors: week[0]?.visitors ?? 0,
      totalVisitors: totals[0]?.visitors ?? 0,
      totalVisits: totals[0]?.visits ?? 0,
      dailyVisitors,
    };
  } catch (error) {
    console.error("Visit stats error:", error instanceof Error ? error.message : "inconnue");
    return {
      ok: false,
      todayVisitors: 0,
      last7Visitors: 0,
      totalVisitors: 0,
      totalVisits: 0,
      dailyVisitors: fillSeries([], days),
    };
  }
}
