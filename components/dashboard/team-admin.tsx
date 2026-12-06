"use client";

import { useCallback, useEffect, useState } from "react";

type TeamAgent = {
  id: string;
  name: string;
  specialty: string;
  instructions: string;
  role: string;
  engine: string;
  isActive: boolean;
  isSystem: boolean;
  missions: { completed: number; failed: number };
};

type Health = {
  summary: string;
  nvidia: { configured: boolean; ok: boolean; detail: string; model: string };
  openai: { configured: boolean; ok: boolean; detail: string; model: string };
};

const ENGINE_LABEL: Record<string, string> = {
  auto: "Automatique (NVIDIA puis OpenAI)",
  nvidia: "NVIDIA en priorité",
  openai: "OpenAI en priorité",
};

export function TeamAdmin() {
  const [agents, setAgents] = useState<TeamAgent[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: "", specialty: "", instructions: "", engine: "auto" });
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const [health, setHealth] = useState<Health | null>(null);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/team/agents", { cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (response.ok) {
      setAgents(data.agents ?? []);
      setCanManage(Boolean(data.canManage));
    } else {
      setMessage(data.error || "Impossible de charger l'équipe.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function patch(id: string, body: Record<string, unknown>) {
    setMessage("");
    const response = await fetch(`/api/team/agents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) setMessage(data.error || "Modification impossible.");
    await load();
    return response.ok;
  }

  async function save() {
    if (creating) {
      const response = await fetch("/api/team/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return setMessage(data.error || "Création impossible.");
      setCreating(false);
      await load();
      return;
    }
    if (editing && (await patch(editing, draft))) setEditing(null);
  }

  async function remove(id: string) {
    const response = await fetch(`/api/team/agents/${id}`, { method: "DELETE" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) setMessage(data.error || "Suppression impossible.");
    await load();
  }

  async function testEngines() {
    setChecking(true);
    setHealth(null);
    setMessage("");
    try {
      const response = await fetch("/api/team/health", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (response.ok) setHealth(data as Health);
      else setMessage(data.error || "Test impossible.");
    } catch {
      setMessage("Test impossible pour le moment.");
    } finally {
      setChecking(false);
    }
  }

  const form = (editing || creating) && (
    <div className="space-y-3 rounded-xl border border-brand-500/40 bg-surface p-4">
      <input
        value={draft.name}
        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        placeholder="Nom de l'agent"
        className="w-full rounded-lg border border-line bg-black/20 p-2 text-sm text-white outline-none focus:border-brand-500"
      />
      <input
        value={draft.specialty}
        onChange={(e) => setDraft({ ...draft, specialty: e.target.value })}
        placeholder="Spécialité"
        className="w-full rounded-lg border border-line bg-black/20 p-2 text-sm text-white outline-none focus:border-brand-500"
      />
      <textarea
        value={draft.instructions}
        onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
        rows={5}
        placeholder="Instructions système"
        className="w-full rounded-lg border border-line bg-black/20 p-2 text-sm text-white outline-none focus:border-brand-500"
      />
      <select
        value={draft.engine}
        onChange={(e) => setDraft({ ...draft, engine: e.target.value })}
        className="w-full rounded-lg border border-line bg-black/20 p-2 text-sm text-white"
      >
        {Object.entries(ENGINE_LABEL).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <button onClick={() => void save()} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-400">
          Enregistrer
        </button>
        <button
          onClick={() => {
            setEditing(null);
            setCreating(false);
          }}
          className="rounded-lg border border-line px-4 py-2 text-sm text-white/70 hover:bg-white/5"
        >
          Annuler
        </button>
      </div>
    </div>
  );

  return (
    <section className="space-y-4">
      {message && <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{message}</div>}

      {canManage && (
        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-white/70">Vérifiez que NVIDIA Nemotron et OpenAI répondent réellement.</p>
            <button
              onClick={() => void testEngines()}
              disabled={checking}
              className="rounded-lg border border-line px-4 py-2 text-sm text-white/80 hover:bg-white/5 disabled:opacity-50"
            >
              {checking ? "Test en cours…" : "Tester les moteurs IA"}
            </button>
          </div>
          {health && (
            <div className="mt-3 space-y-1 text-sm">
              <p className="font-medium text-white">{health.summary}</p>
              <p className={health.nvidia.ok ? "text-emerald-300" : "text-red-300"}>
                NVIDIA ({health.nvidia.model}) : {health.nvidia.detail}
              </p>
              <p className={health.openai.ok ? "text-emerald-300" : health.openai.configured ? "text-red-300" : "text-white/50"}>
                OpenAI ({health.openai.model}) : {health.openai.detail}
              </p>
            </div>
          )}
        </div>
      )}

      {canManage && !creating && !editing && (
        <button
          onClick={() => {
            setDraft({ name: "", specialty: "", instructions: "", engine: "auto" });
            setCreating(true);
          }}
          className="rounded-lg border border-line px-4 py-2 text-sm text-white/80 hover:bg-white/5"
        >
          + Ajouter un spécialiste
        </button>
      )}

      {form}

      <div className="grid gap-3 sm:grid-cols-2">
        {agents.map((agent) => (
          <article key={agent.id} className="rounded-xl border border-line bg-surface p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  {agent.name} {agent.role === "DIRECTOR" && <span className="ml-1 text-xs text-brand-300">Directeur</span>}
                </h3>
                <p className="mt-1 text-xs text-white/50">{agent.specialty}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs ${agent.isActive ? "bg-emerald-500/10 text-emerald-300" : "bg-white/5 text-white/40"}`}>
                {agent.isActive ? "Actif" : "Inactif"}
              </span>
            </div>
            <p className="mt-3 line-clamp-3 text-xs leading-5 text-white/60">{agent.instructions}</p>
            <p className="mt-3 text-xs text-white/40">
              {ENGINE_LABEL[agent.engine] ?? agent.engine} · {agent.missions.completed} tâche(s) réussie(s)
              {agent.missions.failed ? ` · ${agent.missions.failed} échec(s)` : ""}
            </p>
            {canManage && (
              <div className="mt-3 flex flex-wrap gap-2">
                {agent.role !== "DIRECTOR" && (
                  <button
                    onClick={() => void patch(agent.id, { isActive: !agent.isActive })}
                    className="rounded-lg border border-line px-3 py-1.5 text-xs text-white/70 hover:bg-white/5"
                  >
                    {agent.isActive ? "Désactiver" : "Activer"}
                  </button>
                )}
                <button
                  onClick={() => {
                    setCreating(false);
                    setEditing(agent.id);
                    setDraft({ name: agent.name, specialty: agent.specialty, instructions: agent.instructions, engine: agent.engine });
                  }}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs text-white/70 hover:bg-white/5"
                >
                  Modifier
                </button>
                {!agent.isSystem && (
                  <button
                    onClick={() => void remove(agent.id)}
                    className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10"
                  >
                    Supprimer
                  </button>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
