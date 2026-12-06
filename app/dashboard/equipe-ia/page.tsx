"use client";

import { FormEvent, useState } from "react";
import { DashboardTopbar } from "@/components/dashboard/topbar";

type MissionResult = {
  success: boolean;
  status: string;
  conversationId: string;
  provider: string;
  model: string;
  director: string;
  specialists: string[];
  stages: Array<{ agentId: string; agentName: string; role: string; output: string; provider: string; model: string }>;
  result: string;
  error?: string;
  detail?: string;
};

export default function EquipeIAPage() {
  const [mission, setMission] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<MissionResult | null>(null);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mission.trim() || loading) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/agents/orchestrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mission: mission.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || data.detail || "La mission a échoué.");
      setResult(data as MissionResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <DashboardTopbar title="Équipe IA" />
      <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
        <section>
          <p className="text-sm text-emerald-400">NL-AGENT · ORCHESTRATION</p>
          <h1 className="mt-2 text-2xl font-semibold text-white">Directeur IA & spécialistes</h1>
          <p className="mt-2 max-w-3xl text-sm text-white/60">
            Confiez une mission au Directeur IA. Il prépare le plan, sollicite les agents actifs de votre organisation et rassemble leurs contributions.
          </p>
        </section>

        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-6">
          <label htmlFor="mission" className="block text-sm font-medium text-white">Mission à réaliser</label>
          <textarea
            id="mission"
            value={mission}
            onChange={(event) => setMission(event.target.value)}
            maxLength={6000}
            rows={5}
            placeholder="Ex. : prépare une stratégie d'acquisition pour NLAcademy, analyse les publics cibles et propose un plan d'action sur 30 jours…"
            className="w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white outline-none focus:border-emerald-400"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-white/40">{mission.length}/6000 caractères · Les agents actifs sont mobilisés automatiquement.</span>
            <button disabled={loading || !mission.trim()} className="rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-black disabled:cursor-not-allowed disabled:opacity-40">
              {loading ? "Équipe en mission…" : "Lancer la mission"}
            </button>
          </div>
        </form>

        {loading && <div className="rounded-xl border border-emerald-400/20 p-4 text-sm text-emerald-300">Le Directeur planifie, les spécialistes travaillent et la synthèse est en préparation. Gardez cette page ouverte.</div>}
        {error && <div role="alert" className="rounded-xl border border-red-400/30 bg-red-400/5 p-4 text-sm text-red-200">{error}</div>}

        {result && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-white">Mission {result.status === "COMPLETED" ? "terminée" : result.status}</h2>
                <span className="text-xs text-emerald-300">{result.provider} · {result.model}</span>
              </div>
              <p className="mt-2 text-sm text-white/60">Directeur : {result.director} · Spécialistes : {result.specialists.length}</p>
              <p className="mt-1 break-all text-xs text-white/40">Conversation enregistrée : {result.conversationId}</p>
            </div>
            <div className="space-y-3">
              {result.stages.map((stage, index) => (
                <article key={stage.agentId + index} className="rounded-xl border border-white/10 p-4">
                  <div className="flex flex-wrap justify-between gap-2">
                    <h3 className="font-medium text-white">{stage.agentName} · {stage.role}</h3>
                    <span className="text-xs text-white/40">{stage.provider}</span>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-white/75">{stage.output}</p>
                </article>
              ))}
            </div>
            <article className="rounded-2xl border border-white/15 bg-white/[0.04] p-5">
              <h2 className="font-semibold text-white">Livrable final du Directeur IA</h2>
              <div className="mt-3 whitespace-pre-wrap text-sm leading-7 text-white/80">{result.result}</div>
            </article>
          </section>
        )}
      </main>
    </>
  );
}
