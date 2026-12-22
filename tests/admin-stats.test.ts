import assert from "node:assert/strict";
import test from "node:test";

import { countPerDay, fillSeries, lastDays, sumPerDay, total } from "../lib/analytics/series.ts";
import { legacySummary } from "../lib/admin/legacy-sales.ts";

const now = new Date("2026-12-22T15:30:00Z");

test("lastDays renvoie 7 jours finissant aujourd'hui", () => {
  const days = lastDays(7, now);
  assert.equal(days.length, 7);
  assert.equal(days[0], "2026-12-16");
  assert.equal(days[6], "2026-12-22");
});

test("countPerDay remplit les jours vides et ignore les dates hors fenêtre", () => {
  const days = lastDays(7, now);
  const series = countPerDay(
    [new Date("2026-12-22T00:01:00Z"), new Date("2026-12-22T23:59:00Z"), new Date("2026-12-18T10:00:00Z"), new Date("2026-11-01T10:00:00Z")],
    days
  );
  assert.equal(total(series), 3);
  assert.equal(series[6]?.value, 2);
  assert.equal(series[2]?.value, 1);
  assert.equal(series[0]?.value, 0);
});

test("sumPerDay additionne les montants", () => {
  const days = lastDays(7, now);
  const series = sumPerDay(
    [{ date: new Date("2026-12-21T08:00:00Z"), amount: 5000 }, { date: new Date("2026-12-21T09:00:00Z"), amount: 10000 }],
    days
  );
  assert.equal(series[5]?.value, 15000);
  assert.equal(total(series), 15000);
});

test("fillSeries place les lignes SQL sur les bons jours", () => {
  const series = fillSeries([{ d: "2026-12-20", n: 4 }], lastDays(7, now));
  assert.equal(series[4]?.value, 4);
  assert.equal(total(series), 4);
});

test("ventes antérieures : 4 Pro × 44 900 + 3 Starter × 9 900 = 209 300 F", () => {
  const s = legacySummary();
  assert.equal(s.subscriptions, 7);
  assert.equal(s.revenue, 209_300);
});
