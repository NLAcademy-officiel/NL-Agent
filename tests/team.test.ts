import { test } from "node:test";
import assert from "node:assert/strict";

import {
  AiEngineError,
  classifyError,
  createEngine,
  redactSecrets,
  type ProviderAdapter,
} from "../lib/ai/engine-core.ts";
import {
  extractJson,
  finalStatus,
  parsePlan,
  runMission,
  sanitize,
  type AgentLite,
  type CompleteFn,
  type MissionStore,
  type TaskRow,
} from "../lib/team/orchestrator.ts";

/* ---------- moteur IA ---------- */

const ok = (name: "nvidia" | "openai", text = "réponse"): ProviderAdapter => ({
  name,
  model: `${name}-model`,
  call: async () => text,
});
const ko = (name: "nvidia" | "openai", error: unknown): ProviderAdapter => ({
  name,
  model: `${name}-model`,
  call: async () => {
    throw error;
  },
});
const req = { messages: [{ role: "user" as const, content: "salut" }] };

test("TEST 1 — NVIDIA seul répond (aucune clé OpenAI)", async () => {
  const engine = createEngine([ok("nvidia", "bonjour")]);
  const r = await engine.complete(req);
  assert.equal(r.provider, "nvidia");
  assert.equal(r.text, "bonjour");
  assert.equal(r.failures.length, 0);
});

test("TEST 2 — OpenAI prend le relais si NVIDIA échoue", async () => {
  const engine = createEngine([ko("nvidia", { status: 503, message: "down" }), ok("openai", "secours")]);
  const r = await engine.complete(req);
  assert.equal(r.provider, "openai");
  assert.equal(r.failures[0]?.provider, "nvidia");
});

test("TEST 11 — NVIDIA fonctionne alors qu'OpenAI est sans crédit (jamais appelé)", async () => {
  let openaiCalls = 0;
  const openai: ProviderAdapter = {
    name: "openai",
    model: "m",
    call: async () => {
      openaiCalls++;
      throw { status: 429, message: "You have no credits remaining" };
    },
  };
  const r = await createEngine([ok("nvidia"), openai]).complete(req);
  assert.equal(r.provider, "nvidia");
  assert.equal(openaiCalls, 0);
});

test("les deux moteurs en échec : erreur explicite, jamais de fausse réponse", async () => {
  const engine = createEngine([
    ko("nvidia", { status: 401, message: "bad key nvapi-ABCDEF123456" }),
    ko("openai", { status: 429, message: "You have no credits remaining", code: "credit_balance_exhausted" }),
  ]);
  await assert.rejects(
    () => engine.complete(req),
    (e: unknown) => {
      assert.ok(e instanceof AiEngineError);
      assert.equal(e.code, "QUOTA");
      assert.match(e.message, /NVIDIA \(clé refusée\)/);
      assert.match(e.message, /OpenAI \(crédit ou quota épuisé\)/);
      assert.ok(!JSON.stringify(e.failures).includes("nvapi-ABCDEF"));
      return true;
    }
  );
});

test("aucun fournisseur configuré : NO_PROVIDER", async () => {
  await assert.rejects(() => createEngine([]).complete(req), (e: unknown) => e instanceof AiEngineError && e.code === "NO_PROVIDER");
});

test("réponse vide = échec (pas de réponse simulée)", async () => {
  await assert.rejects(() => createEngine([ok("nvidia", "   ")]).complete(req), (e: unknown) => e instanceof AiEngineError);
});

test("préférence openai inverse l'ordre", async () => {
  const r = await createEngine([ok("nvidia"), ok("openai")]).complete({ ...req, prefer: "openai" });
  assert.equal(r.provider, "openai");
});

test("classification des erreurs et masquage des clés", () => {
  assert.equal(classifyError({ status: 401 }), "AUTH");
  assert.equal(classifyError({ status: 429, message: "rate" }), "RATE_LIMIT");
  assert.equal(classifyError({ status: 429, message: "insufficient_quota" }), "QUOTA");
  assert.equal(classifyError({ name: "APIConnectionTimeoutError", message: "Request timed out." }), "TIMEOUT");
  assert.equal(classifyError({ status: 404 }), "MODEL");
  assert.equal(classifyError(new Error("boom")), "UPSTREAM");
  assert.equal(redactSecrets("key sk-abcdefghijkl and Bearer abc.def"), "key [clé masquée] and Bearer [masqué]");
  assert.ok(!sanitize("x nvapi-SECRETSECRET y").includes("SECRET"));
});

/* ---------- orchestrateur ---------- */

const agent = (key: string, name: string): AgentLite => ({
  id: `id-${key}`,
  key,
  name,
  specialty: `spé ${key}`,
  instructions: `instr ${key}`,
  engine: "auto",
});
const director = agent("directeur", "Directeur IA");
const specialists = [agent("analyste", "Analyste IA"), agent("marketing", "Marketing IA"), agent("redacteur", "Rédacteur IA"), agent("developpeur", "Développeur IA")];

function memoryStore() {
  const tasks: TaskRow[] = [];
  const events: { level: string; type: string; message: string }[] = [];
  const mission: Record<string, unknown> = {};
  const store: MissionStore = {
    updateMission: async (p) => void Object.assign(mission, p),
    createTasks: async (items) => {
      for (const t of items) tasks.push({ id: `t${tasks.length}`, status: "PENDING", attempts: 0, output: null, ...t });
      return tasks;
    },
    listTasks: async () => tasks,
    updateTask: async (id, patch) => {
      const t = tasks.find((x) => x.id === id);
      if (t) Object.assign(t, patch);
    },
    addEvent: async (level, type, message) => void events.push({ level, type, message }),
  };
  return { store, tasks, events, mission };
}

const PLAN = JSON.stringify({
  summary: "Approche en 3 volets.",
  tasks: [
    { agent: "analyste", title: "Analyse du marché", instructions: "Analyse" },
    { agent: "marketing", title: "Plan d'acquisition", instructions: "Plan" },
    { agent: "redacteur", title: "Rédaction", instructions: "Rédige" },
  ],
});

/** Faux moteur déterministe : distingue directeur / spécialistes par le prompt système. */
function fakeComplete(opts: { failAgent?: string; failAlways?: boolean } = {}): CompleteFn {
  return async ({ messages }) => {
    const system = messages[0]?.content ?? "";
    if (opts.failAlways) throw new Error("down nvapi-SECRETKEY123");
    if (system.includes("Décompose la mission")) return { text: PLAN, provider: "nvidia", model: "nemo", durationMs: 5 };
    if (system.includes("Contrôle la qualité")) return { text: '{"corrections":[]}', provider: "nvidia", model: "nemo", durationMs: 5 };
    if (system.includes("livrable final")) return { text: "LIVRABLE FINAL", provider: "nvidia", model: "nemo", durationMs: 5 };
    if (opts.failAgent && system.startsWith(`Tu es ${opts.failAgent}`)) throw new Error("agent en panne");
    return { text: `contribution de ${system.slice(0, 20)}`, provider: "nvidia", model: "nemo", durationMs: 5 };
  };
}

test("parsePlan : JSON dans un bloc, agents inconnus ignorés, bornes respectées", () => {
  const text = "```json\n" + JSON.stringify({ tasks: [{ agent: "Analyste IA", title: "a", instructions: "b" }, { agent: "inconnu", title: "x", instructions: "y" }] }) + "\n```";
  const plan = parsePlan(text, specialists, 6);
  assert.equal(plan?.tasks.length, 1);
  assert.equal(plan?.tasks[0]?.agent.key, "analyste");
  assert.equal(parsePlan("pas du json", specialists, 6), null);
  assert.equal(extractJson("rien"), null);
  assert.equal(finalStatus([{ status: "COMPLETED" }, { status: "FAILED" }]), "PARTIAL");
  assert.equal(finalStatus([{ status: "FAILED" }]), "FAILED");
});

test("TESTS 3-6 — mission : plan, ≥3 agents, contributions, synthèse du Directeur", async () => {
  const m = memoryStore();
  const out = await runMission({ objective: "Stratégie d'acquisition", director, specialists, store: m.store, complete: fakeComplete() });
  assert.equal(out.status, "COMPLETED");
  assert.equal(out.finalResult, "LIVRABLE FINAL");
  assert.equal(m.tasks.length, 3);
  assert.equal(new Set(m.tasks.map((t) => t.agentName)).size, 3);
  assert.ok(m.tasks.every((t) => t.status === "COMPLETED" && t.output));
  assert.ok(m.events.some((e) => e.type === "synthesis"));
});

test("TEST 9 — un agent échoue : mission PARTIELLE, synthèse produite, échec journalisé", async () => {
  const m = memoryStore();
  const out = await runMission({ objective: "Mission", director, specialists, store: m.store, complete: fakeComplete({ failAgent: "Marketing IA" }) });
  assert.equal(out.status, "PARTIAL");
  assert.equal(out.finalResult, "LIVRABLE FINAL");
  const failed = m.tasks.find((t) => t.agentName === "Marketing IA");
  assert.equal(failed?.status, "FAILED");
  assert.equal(failed?.attempts, 2);
  assert.ok(m.events.some((e) => e.type === "task_failed"));
});

test("reprise : seules les tâches échouées sont relancées", async () => {
  const m = memoryStore();
  await runMission({ objective: "Mission", director, specialists, store: m.store, complete: fakeComplete({ failAgent: "Marketing IA" }) });
  const doneBefore = m.tasks.filter((t) => t.status === "COMPLETED").map((t) => t.output);
  const out = await runMission({ objective: "Mission", director, specialists, store: m.store, complete: fakeComplete() });
  assert.equal(out.status, "COMPLETED");
  assert.deepEqual(m.tasks.filter((t) => t.agentName !== "Marketing IA").map((t) => t.output), doneBefore);
  assert.ok(m.events.some((e) => e.type === "resume"));
});

test("moteur totalement indisponible : mission FAILED avec erreur explicite, clé masquée", async () => {
  const m = memoryStore();
  const out = await runMission({ objective: "Mission", director, specialists, store: m.store, complete: fakeComplete({ failAlways: true }) });
  assert.equal(out.status, "FAILED");
  assert.equal(out.finalResult, null);
  assert.ok(out.error && !out.error.includes("SECRETKEY"));
});

test("budget de temps dépassé : pas de boucle, tâches marquées échouées", async () => {
  const m = memoryStore();
  let t = 0;
  const out = await runMission({
    objective: "Mission", director, specialists, store: m.store, complete: fakeComplete(),
    now: () => (t += 100_000), limits: { budgetMs: 150_000, reserveMs: 10_000 },
  });
  assert.ok(out.status === "FAILED" || out.status === "PARTIAL");
  assert.ok(m.tasks.every((x) => x.attempts <= 2));
});

test("la concurrence est bornée", async () => {
  const m = memoryStore();
  let running = 0, peak = 0;
  const base = fakeComplete();
  const complete: CompleteFn = async (r) => {
    if (r.messages[0]?.content.startsWith("Tu es") && !r.messages[0].content.includes("Décompose") && !r.messages[0].content.includes("Contrôle") && !r.messages[0].content.includes("livrable")) {
      running++; peak = Math.max(peak, running);
      await new Promise((res) => setTimeout(res, 15));
      running--;
    }
    return base(r);
  };
  await runMission({ objective: "M", director, specialists, store: m.store, complete, limits: { concurrency: 2 } });
  assert.ok(peak <= 2, `pic ${peak}`);
});
