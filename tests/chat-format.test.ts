import { test } from "node:test";
import assert from "node:assert/strict";

import { parseMarkdown, speechText, toneOf } from "../lib/chat/markdown.ts";
import {
  QUOTA_WINDOW_MS,
  evaluateWindow,
  limitFor,
  tierForAccess,
  unitsForRequest,
} from "../lib/billing/quota.ts";

test("titres, tableaux, listes et paragraphes", () => {
  const blocks = parseMarkdown(
    "# Offres\n\nVoici le détail :\n\n| Offre | Prix | Inclus |\n|---|---|---|\n| Starter | 5 000 | ✅ |\n| Pro | 10 000 | ❌ |\n\n- un\n- deux\n\n1. a\n2. b"
  );
  assert.deepEqual(blocks.map((b) => b.type), ["heading", "p", "table", "ul", "ol"]);
  const table = blocks[2];
  assert.ok(table && table.type === "table");
  assert.deepEqual(table.header, ["Offre", "Prix", "Inclus"]);
  assert.equal(table.rows.length, 2);
  assert.equal(table.rows[1]?.[2], "❌");
});

test("couleurs : ✅ vert, ❌ rouge, ⚠️ orange", () => {
  assert.equal(toneOf("✅ Paiement confirmé"), "success");
  assert.equal(toneOf("❌ Échec"), "danger");
  assert.equal(toneOf("⚠️ Attention"), "warning");
  assert.equal(toneOf("Texte normal"), null);
});

test("un tableau incomplet ne casse pas le rendu", () => {
  const blocks = parseMarkdown("| A | B |\n|---|---|\n| 1 |");
  const table = blocks[0];
  assert.ok(table && table.type === "table");
  assert.deepEqual(table.rows[0], ["1", ""]);
});

test("texte à lire : pas de symboles ni de pipes", () => {
  const out = speechText("**Résumé**\n\n| Offre | Prix |\n|---|---|\n| Pro | 10 000 |\n\n✅ Terminé https://x.io");
  assert.ok(!/[|*✅#]/u.test(out), out);
  assert.match(out, /Pro, 10 000/);
  assert.match(out, /lien/);
});

test("quota : consomme, bloque, puis se réinitialise exactement après 2 h", () => {
  const t0 = 1_000_000;
  const limit = 20;
  let w = evaluateWindow(null, t0, 3, limit);
  assert.ok(w.allowed && w.remaining === 17);
  assert.equal(w.resetAt, t0 + QUOTA_WINDOW_MS);

  let cur = w.window;
  for (let i = 0; i < 17; i++) {
    w = evaluateWindow(cur, t0 + 1000, 1, limit);
    assert.ok(w.allowed);
    cur = w.window;
  }
  const blocked = evaluateWindow(cur, t0 + 60_000, 1, limit);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.resetAt, t0 + 2 * 60 * 60 * 1000);

  const after = evaluateWindow(cur, t0 + QUOTA_WINDOW_MS, 1, limit);
  assert.ok(after.allowed);
  assert.equal(after.window.start, t0 + QUOTA_WINDOW_MS);
  assert.equal(after.window.used, 1);
});

test("quota : un message avec pièce jointe coûte 3, niveaux d'offre", () => {
  assert.equal(unitsForRequest({ hasAttachments: true }), 3);
  assert.equal(unitsForRequest({ hasAttachments: false }), 1);
  assert.equal(tierForAccess({ allowed: false, planName: null }, false), "visitor");
  assert.equal(tierForAccess({ allowed: true, planName: "Pro" }, false), "Pro");
  assert.equal(tierForAccess({ allowed: true, planName: null }, true), "unlimited");
  assert.ok(limitFor("Business") > limitFor("Pro") && limitFor("Pro") > limitFor("Starter"));
  assert.equal(limitFor("unlimited"), Infinity);
});
