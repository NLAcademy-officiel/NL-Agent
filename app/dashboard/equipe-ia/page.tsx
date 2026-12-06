"use client";

import { useEffect, useState } from "react";
import { DashboardTopbar } from "@/components/dashboard/topbar";

type Agent = { id: string; name: string; title: string; department: string; mission: string; status: string };
type Result = { assignedAgent: { id: string; name: string; department: string }; answer: string; requiresHumanApproval: boolean };

export default function InternalTeamPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [agentId, setAgentId] = useState("director");
  const [task, setTask] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [aiConfigured, setAiConfigured] = useState(false);

  useEffect(() => {
    fetch("/api/internal/team")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Accès impossible.");
        setAgents(data.agents || []);
        setAiConfigured(Boolean(data.aiConfigured));
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Erreur de chargement."));
  }, []);

  async function runTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/internal/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId, task })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "La mission a échoué.");
      setResult(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Erreur inattendue.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <DashboardTopbar title="Équipe IA NLAcademy" />
      <main className="mx-auto max-w-6xl space-y-8 p-5 md:p-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-400">Centre de commandement</p>
          <h1 className="mt-2 text-3xl font-bold text-white">L'équipe IA de NLAcademy</h1>
          <p className="mt-2 max-w-3xl text-sm text-white/60">Attribuez une mission au Directeur IA ou directement à un spécialiste. Les agents analysent et produisent des livrables ; les actions externes restent soumises à autorisation.</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <button key={agent.id} type="button" onClick={() => setAgentId(agent.id)}
              className={`rounded-2xl border p-4 text-left transition ${agentId === agent.id ? "border-brand-400 bg-brand-500/10" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"}`}>
              <div className="flex items-start justify-between gap-3">
                <span className="font-semibold text-white">{agent.name}</span>
                <span className="rounded-full border border-emerald-500/30 px-2 py-0.5 text-[10px] text-emerald-300">Prêt</span>
              </div>
              <p className="mt-1 text-xs text-brand-300">{agent.title}</p>
              <p className="mt-3 text-sm leading-6 text-white/60">{agent.mission}</p>
            </button>
          ))}
        </div>

        <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <form onSubmit={runTask} className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div>
              <h2 className="text-lg font-semibold text-white">Donner une mission</h2>
              <p className="mt-1 text-sm text-white/50">Le Directeur IA choisit automatiquement le pôle le plus pertinent selon les mots-clés de la demande.</p>
            </div>
            <label className="block text-sm text-white/70" htmlFor="team-agent">Agent responsable</label>
            <select id="team-agent" value={agentId} onChange={(event) => setAgentId(event.target.value)} className="w-full rounded-xl border border-white/10 bg-[#111827] px-3 py-3 text-sm text-white">
              <option value="director">Directeur IA — attribution automatique</option>
              {agents.filter((agent) => agent.id !== "director").map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
            </select>
            <label className="block text-sm text-white/70" htmlFor="team-task">Description de la mission</label>
            <textarea id="team-task" required minLength={5} maxLength={6000} rows={7} value={task} onChange={(event) => setTask(event.target.value)} placeholder="Exemple : prépare un calendrier de contenu sur 30 jours pour promouvoir NLAcademy Learn..." className="w-full resize-y rounded-xl border border-white/10 bg-[#111827] px-3 py-3 text-sm text-white outline-none placeholder:text-white/30 focus:border-brand-400" />
            <button disabled={loading || !aiConfigured} className="rounded-xl bg-brand-500 px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40">
              {loading ? "Mission en cours..." : "Lancer la mission"}
            </button>
            {!aiConfigured && <p className="text-xs text-amber-300">La clé IA serveur doit être configurée pour exécuter les missions.</p>}
          </form>

          <aside className="space-y-4">
            <div className="rounded-2xl border border-white/10 p-5">
              <h2 className="font-semibold text-white">Règles de gouvernance</h2>
              <ul className="mt-3 space-y-2 text-sm leading-6 text-white/60">
                <li>• Analyse, rédaction et planification autorisées.</li>
                <li>• Publication sur les réseaux : validation humaine.</li>
                <li>• Paiements et décaissements AfriPay : validation humaine.</li>
                <li>• Dépenses publicitaires : validation humaine.</li>
                <li>• Déploiement et suppression : validation humaine.</li>
              </ul>
            </div>
            <div className="rounded-2xl border border-white/10 p-5">
              <h2 className="font-semibold text-white">État du système</h2>
              <p className="mt-3 text-sm text-white/60">Moteur IA : <span className={aiConfigured ? "text-emerald-300" : "text-amber-300"}>{aiConfigured ? "configuré" : "non configuré"}</span></p>
              <p className="mt-2 text-sm text-white/60">Agents spécialisés : {agents.length}</p>
              <p className="mt-2 text-xs text-white/40">Les connexions sociales et les outils d'exécution seront activés séparément après autorisation des comptes.</p>
            </div>
          </aside>
        </section>

        {error && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">{error}</div>}
        {result && (
          <section className="space-y-3 rounded-2xl border border-brand-400/30 bg-brand-500/5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs uppercase tracking-wider text-brand-300">Mission traitée par</p>
                <h2 className="mt-1 text-lg font-semibold text-white">{result.assignedAgent.name}</h2>
                <p className="text-xs text-white/50">{result.assignedAgent.department}</p>
              </div>
              <span className="rounded-full border border-amber-400/30 px-3 py-1 text-xs text-amber-200">Validation humaine requise pour action externe</span>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-sm leading-7 text-white/80">{result.answer}</pre>
          </section>
        )}
      </main>
    </>
  );
}
