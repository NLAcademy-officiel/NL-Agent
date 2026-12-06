"use client";

import { useEffect, useState } from "react";
import { DashboardTopbar } from "@/components/dashboard/topbar";

type Agent = { id: string; name: string; title: string; department: string; mission: string; status: string; operational: boolean };
type MissionStep = { id: string; agentId: string; agentName: string; department: string; position: number; status: string; output: string | null; executionMode: string; errorMessage: string | null; startedAt: string | null; completedAt: string | null };
type Mission = {
  id: string; requestedAgentId: string; assignedAgentId: string;
  assignedAgentName: string; department: string; task: string;
  answer: string | null; status: string; executionMode: string;
  errorMessage: string | null; requiresHumanApproval: boolean; createdAt: string;
  steps?: MissionStep[];
};
type Result = { missionId: string; mode: "SIMULATION" | "COORDINATED_SIMULATION" | "LIVE"; fallback?: boolean; notice?: string; steps?: MissionStep[]; assignedAgent: { id: string; name: string; department: string }; answer: string; requiresHumanApproval: boolean };

function statusLabel(status: string) {
  if (status === "COMPLETED") return "Terminée";
  if (status === "FAILED") return "Échec";
  if (status === "PENDING") return "En cours";
  return status;
}

export default function InternalTeamPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [totalMissions, setTotalMissions] = useState(0);
  const [agentId, setAgentId] = useState("director");
  const [mode, setMode] = useState<"SIMULATION" | "COORDINATED_SIMULATION" | "LIVE">("COORDINATED_SIMULATION");
  const [task, setTask] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [aiConfigured, setAiConfigured] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);

  async function refreshData() {
    const response = await fetch("/api/internal/team", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Accès impossible.");
    setAgents(data.agents || []);
    setMissions(data.missions || []);
    setTotalMissions(data.totalMissions || 0);
    setAiConfigured(Boolean(data.aiConfigured));
  }

  useEffect(() => {
    refreshData()
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Erreur de chargement."))
      .finally(() => setLoadingHistory(false));
  }, []);

  async function runTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/internal/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId, task, mode })
      });
      const data = await response.json();
      await refreshData();
      if (!response.ok) throw new Error(data.error || "La mission a échoué.");
      setResult(data);
      setTask("");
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
          <p className="mt-2 max-w-3xl text-sm text-white/60">Attribuez une mission au Directeur IA ou directement à un spécialiste. Les agents préparent des livrables ; les actions externes restent soumises à autorisation.</p>
        </div>

        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs text-white/50">Agents définis</p>
            <p className="mt-2 text-2xl font-bold text-white">{agents.length}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs text-white/50">Missions enregistrées</p>
            <p className="mt-2 text-2xl font-bold text-white">{totalMissions}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs text-white/50">Moteur OpenAI</p>
            <p className={`mt-2 text-lg font-semibold ${aiConfigured ? "text-emerald-300" : "text-amber-300"}`}>{aiConfigured ? "Clé détectée" : "Clé absente"}</p>
            <p className="mt-1 text-xs text-white/40">La présence de la clé ne garantit pas un solde API disponible.</p>
          </div>
        </section>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <button key={agent.id} type="button" onClick={() => setAgentId(agent.id)}
              className={`rounded-2xl border p-4 text-left transition ${agentId === agent.id ? "border-brand-400 bg-brand-500/10" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"}`}>
              <div className="flex items-start justify-between gap-3">
                <span className="font-semibold text-white">{agent.name}</span>
                <span className="rounded-full border border-sky-500/30 px-2 py-0.5 text-[10px] text-sky-200">Configuré</span>
              </div>
              <p className="mt-1 text-xs text-brand-300">{agent.title}</p>
              <p className="mt-3 text-sm leading-6 text-white/60">{agent.mission}</p>
              <p className="mt-3 text-[11px] text-white/35">Opérationnel : non vérifié</p>
            </button>
          ))}
        </div>

        <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <form onSubmit={runTask} className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div>
              <h2 className="text-lg font-semibold text-white">Donner une mission</h2>
              <p className="mt-1 text-sm text-white/50">Teste le routage et l’historique sans consommer de crédits OpenAI. Le mode réel sera disponible lorsque ton compte API sera rechargé.</p>
            </div>
            <label className="block text-sm text-white/70" htmlFor="team-agent">Agent responsable</label>
            <select id="team-agent" value={agentId} onChange={(event) => setAgentId(event.target.value)} className="w-full rounded-xl border border-white/10 bg-[#111827] px-3 py-3 text-sm text-white">
              <option value="director">Directeur IA — attribution automatique</option>
              {agents.filter((agent) => agent.id !== "director").map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
            </select>
            <label className="block text-sm text-white/70" htmlFor="team-mode">Mode d’exécution</label>
            <select id="team-mode" value={mode} onChange={(event) => setMode(event.target.value as "SIMULATION" | "LIVE")} className="w-full rounded-xl border border-white/10 bg-[#111827] px-3 py-3 text-sm text-white">
              <option value="COORDINATED_SIMULATION">Coordination multi-agents — simulation gratuite</option>\n              <option value="SIMULATION">Simulation simple — un seul agent</option>
              <option value="LIVE" disabled={!aiConfigured}>IA réelle — nécessite des crédits OpenAI</option>
            </select>
            <label className="block text-sm text-white/70" htmlFor="team-task">Description de la mission</label>
            <textarea id="team-task" required minLength={5} maxLength={6000} rows={7} value={task} onChange={(event) => setTask(event.target.value)} placeholder="Exemple : prépare un calendrier de contenu sur 30 jours pour promouvoir NLAcademy Learn..." className="w-full resize-y rounded-xl border border-white/10 bg-[#111827] px-3 py-3 text-sm text-white outline-none placeholder:text-white/30 focus:border-brand-400" />
            <button disabled={loading || (mode === "LIVE" && !aiConfigured)} className="rounded-xl bg-brand-500 px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40">
              {loading ? "Mission en cours..." : mode === "LIVE" ? "Lancer la mission IA" : mode === "COORDINATED_SIMULATION" ? "Lancer la coordination" : "Lancer la simulation"}
            </button>
            {mode !== "LIVE" && <p className="text-xs text-sky-200">Mode de démonstration locale : aucun crédit OpenAI consommé. La coordination enchaîne plusieurs spécialistes et conserve chaque étape.</p>}
            {mode === "LIVE" && !aiConfigured && <p className="text-xs text-amber-300">La clé API n’est pas détectée. Choisis la simulation ou configure la clé serveur.</p>}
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
              <p className="mt-3 text-sm text-white/60">Agents enregistrés : {agents.length}</p>
              <p className="mt-2 text-sm text-white/60">Historique persistant : <span className="text-emerald-300">enregistré via la base de données</span></p>
              <p className="mt-2 text-xs text-white/40">Les connexions sociales et outils d'exécution seront activés séparément, après autorisation des comptes.</p>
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
                <p className="text-xs text-white/50">{result.assignedAgent.department} · Réf. {result.missionId}</p>
              </div>
              <span className={`rounded-full border px-3 py-1 text-xs ${result.mode === "SIMULATION" ? "border-sky-400/30 text-sky-200" : "border-amber-400/30 text-amber-200"}`}>{result.mode === "COORDINATED_SIMULATION" ? "Coordination multi-agents simulée" : result.mode === "SIMULATION" ? "Simulation — résultat non IA" : "Exécution IA réelle"}</span>
            </div>
            {result.notice && <p className="text-xs text-sky-200">{result.notice}</p>}
            <pre className="whitespace-pre-wrap font-sans text-sm leading-7 text-white/80">{result.answer}</pre>\n            {result.steps && <div className="space-y-3"><h3 className="font-semibold text-white">Étapes exécutées</h3>{result.steps.map((step) => <article key={step.id} className="rounded-xl border border-white/10 p-3"><p className="text-sm font-semibold text-white">{step.position}. {step.agentName} <span className="font-normal text-white/45">— {step.department}</span></p><p className="mt-2 text-xs text-white/60 whitespace-pre-wrap">{step.output}</p></article>)}</div>}
            <p className="text-xs text-white/45">Toute action externe reste soumise à validation humaine.</p>
          </section>
        )}

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-white">Historique des missions</h2>
              <p className="mt-1 text-sm text-white/50">Les 20 dernières missions de ton compte, avec leur résultat ou leur erreur.</p>
            </div>
            <button type="button" onClick={() => { setLoadingHistory(true); refreshData().catch((cause) => setError(cause instanceof Error ? cause.message : "Erreur de chargement.")).finally(() => setLoadingHistory(false)); }} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white/70 hover:bg-white/5">Actualiser</button>
          </div>
          {loadingHistory ? <p className="text-sm text-white/50">Chargement de l'historique...</p> :
            missions.length === 0 ? <div className="rounded-xl border border-dashed border-white/15 p-6 text-sm text-white/45">Aucune mission enregistrée pour le moment.</div> :
            <div className="space-y-3">
              {missions.map((mission) => (
                <article key={mission.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-white">{mission.assignedAgentName} <span className="text-xs font-normal text-white/40">· {mission.department}</span></p>
                    <span className={`rounded-full border px-2 py-1 text-[10px] ${mission.status === "COMPLETED" ? "border-emerald-500/30 text-emerald-300" : mission.status === "FAILED" ? "border-red-500/30 text-red-300" : "border-amber-500/30 text-amber-200"}`}>{statusLabel(mission.status)}</span>
                  </div>
                  <p className="mt-2 text-sm text-white/75">{mission.task}</p>
                  {mission.answer && <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap font-sans text-xs leading-6 text-white/60">{mission.answer}</pre>}\n                  {mission.steps && mission.steps.length > 0 && <div className="mt-3 space-y-2">{mission.steps.map((step) => <div key={step.id} className="rounded-lg border border-white/10 p-3"><p className="text-xs font-semibold text-white">{step.position}. {step.agentName} — {step.status}</p><p className="mt-1 text-xs text-white/50 whitespace-pre-wrap">{step.output}</p></div>)}</div>}
                  {mission.errorMessage && <p className="mt-3 text-xs text-red-300">{mission.errorMessage}</p>}
                  <p className="mt-3 text-[10px] text-white/30">{new Date(mission.createdAt).toLocaleString("fr-FR")} · {mission.executionMode === "SIMULATION" ? "Simulation" : "Exécution IA"} · ID {mission.id}</p>
                </article>
              ))}
            </div>
          }
        </section>
      </main>
    </>
  );
}
