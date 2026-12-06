"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import { DashboardTopbar } from "@/components/dashboard/topbar";
import { TeamAdmin } from "@/components/dashboard/team-admin";

type Task = {
  id: string;
  agentName: string;
  title: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";
  attempts: number;
  output: string | null;
  error: string | null;
  provider: string | null;
  durationMs: number | null;
};

type MissionEvent = { id: string; level: string; type: string; message: string; createdAt: string };

type Mission = {
  id: string;
  title: string;
  objective: string;
  status: string;
  plan: { summary?: string } | null;
  finalResult: string | null;
  provider: string | null;
  model: string | null;
  error: string | null;
  createdAt: string;
  tasks: Task[];
  events: MissionEvent[];
};

type MissionSummary = { id: string; title: string; status: string; createdAt: string; _count: { tasks: number } };

const ACTIVE = ["PENDING", "PLANNING", "RUNNING", "SYNTHESIZING"];

const STATUS_LABEL: Record<string, string> = {
  PENDING: "En attente",
  PLANNING: "Le Directeur planifie",
  RUNNING: "Les spécialistes travaillent",
  SYNTHESIZING: "Synthèse en cours",
  COMPLETED: "Terminée",
  PARTIAL: "Terminée partiellement",
  FAILED: "Échec",
};

const TASK_LABEL: Record<Task["status"], string> = {
  PENDING: "En attente",
  RUNNING: "En cours",
  COMPLETED: "Terminé",
  FAILED: "Échec",
};

function statusClass(status: string) {
  if (status === "COMPLETED") return "bg-emerald-500/10 text-emerald-300";
  if (status === "FAILED") return "bg-red-500/10 text-red-300";
  if (status === "PARTIAL") return "bg-amber-500/10 text-amber-200";
  return "bg-brand-500/10 text-brand-300";
}

function EquipeIA() {
  const router = useRouter();
  const params = useSearchParams();
  const missionId = params.get("mission");

  const [tab, setTab] = useState<"mission" | "history" | "team">("mission");
  const [objective, setObjective] = useState("");
  const [mission, setMission] = useState<Mission | null>(null);
  const [history, setHistory] = useState<MissionSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [subscriptionRequired, setSubscriptionRequired] = useState(false);
  const [copied, setCopied] = useState(false);
  const polling = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (polling.current) clearInterval(polling.current);
    polling.current = null;
  }, []);

  const fetchMission = useCallback(async (id: string) => {
    const response = await fetch(`/api/team/missions/${id}`, { cache: "no-store" });
    if (!response.ok) return null;
    const data = await response.json();
    return data.mission as Mission;
  }, []);

  const startPolling = useCallback(
    (id: string) => {
      stopPolling();
      polling.current = setInterval(async () => {
        const fresh = await fetchMission(id).catch(() => null);
        if (!fresh) return;
        setMission(fresh);
        if (!ACTIVE.includes(fresh.status)) stopPolling();
      }, 2500);
    },
    [fetchMission, stopPolling]
  );

  const loadHistory = useCallback(async () => {
    const response = await fetch("/api/team/missions", { cache: "no-store" });
    if (response.ok) setHistory((await response.json()).missions ?? []);
  }, []);

  // Rechargement de la page : on retrouve la mission depuis la base (paramètre ?mission=).
  useEffect(() => {
    void loadHistory();
    if (!missionId) {
      setMission(null);
      return;
    }
    void fetchMission(missionId).then((m) => {
      if (m) {
        setMission(m);
        setTab("mission");
        if (ACTIVE.includes(m.status)) startPolling(m.id);
      }
    });
    return stopPolling;
  }, [missionId, fetchMission, loadHistory, startPolling, stopPolling]);

  async function execute(id: string) {
    setBusy(true);
    setError("");
    startPolling(id);

    try {
      const response = await fetch(`/api/team/missions/${id}/run`, { method: "POST" });
      const data = await response.json().catch(() => ({}));

      if (response.status === 402) setSubscriptionRequired(true);
      if (!response.ok) setError(data.error || "L'exécution de la mission a échoué.");
      if (data.mission) setMission(data.mission as Mission);
    } catch {
      setError("Connexion interrompue. La mission continue peut-être : rechargez la page pour voir son état.");
    } finally {
      stopPolling();
      const fresh = await fetchMission(id).catch(() => null);
      if (fresh) setMission(fresh);
      setBusy(false);
      void loadHistory();
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || objective.trim().length < 10) return;

    setBusy(true);
    setError("");
    setSubscriptionRequired(false);
    setMission(null);

    try {
      const response = await fetch("/api/team/missions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objective }),
      });
      const data = await response.json().catch(() => ({}));

      if (response.status === 402) setSubscriptionRequired(true);
      if (!response.ok) {
        setError(data.error || "Impossible de créer la mission.");
        setBusy(false);
        return;
      }

      setObjective("");
      router.replace(`/dashboard/equipe-ia?mission=${data.id}`);
      await execute(data.id as string);
    } catch {
      setError("Une erreur est survenue. Réessayez dans un instant.");
      setBusy(false);
    }
  }

  async function copyResult() {
    if (!mission?.finalResult) return;
    try {
      await navigator.clipboard.writeText(mission.finalResult);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* copie indisponible */
    }
  }

  const running = mission ? ACTIVE.includes(mission.status) : false;

  return (
    <>
      <DashboardTopbar title="Équipe IA" />

      <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
        <section>
          <p className="text-sm font-medium text-brand-300">NL Agent · Équipe IA</p>
          <h1 className="mt-1 text-2xl font-semibold text-white">Directeur IA et spécialistes</h1>
          <p className="mt-2 max-w-3xl text-sm text-white/60">
            Décrivez une mission : le Directeur la décompose, mobilise les spécialistes, contrôle leurs
            contributions puis vous remet un livrable final, enregistré dans votre espace.
          </p>
        </section>

        <div className="flex gap-2 border-b border-line">
          {(
            [
              ["mission", "Mission"],
              ["history", `Historique (${history.length})`],
              ["team", "Équipe"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium transition ${
                tab === id ? "border-brand-500 text-white" : "border-transparent text-white/50 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "team" && <TeamAdmin />}

        {tab === "history" && (
          <section className="space-y-2">
            {history.length === 0 && <p className="text-sm text-white/50">Aucune mission pour le moment.</p>}
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => router.replace(`/dashboard/equipe-ia?mission=${item.id}`)}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4 text-left transition hover:border-brand-500/50"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-white">{item.title}</span>
                  <span className="text-xs text-white/40">
                    {new Date(item.createdAt).toLocaleString("fr-FR")} · {item._count.tasks} tâche(s)
                  </span>
                </span>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs ${statusClass(item.status)}`}>
                  {STATUS_LABEL[item.status] ?? item.status}
                </span>
              </button>
            ))}
          </section>
        )}

        {tab === "mission" && (
          <>
            <form onSubmit={submit} className="space-y-3 rounded-2xl border border-line bg-surface p-4 sm:p-6">
              <label htmlFor="objective" className="block text-sm font-medium text-white">
                Mission à confier à l&apos;équipe
              </label>
              <textarea
                id="objective"
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                maxLength={6000}
                rows={5}
                disabled={busy}
                placeholder="Ex. : prépare une stratégie d'acquisition pour NLAcademy : analyse des publics, plan marketing sur 30 jours, contenus à produire et organisation du suivi."
                className="w-full rounded-xl border border-line bg-black/20 p-3 text-sm text-white outline-none focus:border-brand-500 disabled:opacity-60"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-white/40">{objective.length}/6000 caractères</span>
                <button
                  disabled={busy || objective.trim().length < 10}
                  className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {busy ? "Équipe en mission…" : "Lancer la mission"}
                </button>
              </div>
            </form>

            {subscriptionRequired && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
                Un abonnement ou un essai actif est nécessaire pour lancer une mission.{" "}
                <Link href="/dashboard/abonnement" className="font-semibold underline">
                  Voir les offres
                </Link>
              </div>
            )}

            {error && (
              <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
                {error}
              </div>
            )}

            {mission && (
              <section className="space-y-4">
                <div className="rounded-2xl border border-line bg-surface p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-semibold text-white">{mission.title}</h2>
                    <span className={`rounded-full px-2.5 py-1 text-xs ${statusClass(mission.status)}`}>
                      {STATUS_LABEL[mission.status] ?? mission.status}
                    </span>
                  </div>
                  {mission.plan?.summary && (
                    <p className="mt-3 text-sm leading-6 text-white/70">
                      <span className="font-medium text-white">Plan du Directeur : </span>
                      {mission.plan.summary}
                    </p>
                  )}
                  {running && (
                    <p className="mt-3 text-xs text-brand-300">
                      Exécution en cours — gardez cette page ouverte ou revenez plus tard : tout est enregistré.
                    </p>
                  )}
                  {mission.error && <p className="mt-3 text-sm text-red-300">{mission.error}</p>}
                  {!running && (mission.status === "FAILED" || mission.status === "PARTIAL") && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void execute(mission.id)}
                      className="mt-3 rounded-lg border border-line px-4 py-2 text-sm text-white/80 transition hover:bg-white/5 disabled:opacity-50"
                    >
                      Reprendre les tâches échouées
                    </button>
                  )}
                </div>

                {mission.tasks.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-white">
                      Agents mobilisés ({new Set(mission.tasks.map((t) => t.agentName)).size})
                    </h3>
                    {mission.tasks.map((task) => (
                      <article key={task.id} className="rounded-xl border border-line bg-surface p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-sm font-medium text-white">
                            {task.agentName} · {task.title}
                          </h4>
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs ${
                              task.status === "COMPLETED"
                                ? "bg-emerald-500/10 text-emerald-300"
                                : task.status === "FAILED"
                                  ? "bg-red-500/10 text-red-300"
                                  : "bg-brand-500/10 text-brand-300"
                            }`}
                          >
                            {TASK_LABEL[task.status]}
                          </span>
                        </div>
                        {task.output && (
                          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-white/75">{task.output}</p>
                        )}
                        {task.status === "FAILED" && task.error && (
                          <p className="mt-3 text-sm text-red-300">
                            Échec après {task.attempts} tentative(s) : {task.error}
                          </p>
                        )}
                        {task.provider && (
                          <p className="mt-2 text-xs text-white/30">
                            {task.provider}
                            {task.durationMs ? ` · ${(task.durationMs / 1000).toFixed(1)} s` : ""}
                          </p>
                        )}
                      </article>
                    ))}
                  </div>
                )}

                {mission.finalResult && (
                  <article className="rounded-2xl border border-brand-500/40 bg-brand-500/5 p-5">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-semibold text-white">Livrable final du Directeur IA</h3>
                      <button
                        type="button"
                        onClick={() => void copyResult()}
                        className="rounded-lg border border-line px-3 py-1.5 text-xs text-white/70 hover:bg-white/5"
                      >
                        {copied ? "Copié" : "Copier"}
                      </button>
                    </div>
                    <div className="mt-3 whitespace-pre-wrap text-sm leading-7 text-white/85">{mission.finalResult}</div>
                    {mission.provider && (
                      <p className="mt-3 text-xs text-white/30">
                        Rédigé via {mission.provider}
                        {mission.model ? ` · ${mission.model}` : ""}
                      </p>
                    )}
                  </article>
                )}

                {mission.events.length > 0 && (
                  <details className="rounded-xl border border-line bg-surface p-4">
                    <summary className="cursor-pointer text-sm text-white/70">
                      Journal d&apos;exécution ({mission.events.length})
                    </summary>
                    <ul className="mt-3 space-y-1.5 text-xs">
                      {mission.events.map((event) => (
                        <li
                          key={event.id}
                          className={
                            event.level === "error"
                              ? "text-red-300"
                              : event.level === "warn"
                                ? "text-amber-200"
                                : "text-white/50"
                          }
                        >
                          {new Date(event.createdAt).toLocaleTimeString("fr-FR")} — {event.message}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </>
  );
}

export default function EquipeIAPage() {
  return (
    <Suspense fallback={null}>
      <EquipeIA />
    </Suspense>
  );
}
