"use client";

import { FormEvent, useState } from "react";

import { IconChat, IconEdit, IconFolder, IconPlus, IconTrash } from "@/components/chat/icons";
import { newId, type Conversation, type Project } from "@/lib/chat/storage";

const MAX_INSTRUCTIONS = 1500;

type Props = {
  projects: Project[];
  conversations: Conversation[];
  onChange: (projects: Project[]) => void;
  onStartChat: (projectId: string) => void;
  onOpenConversation: (conversationId: string) => void;
};

export function ProjectsView({
  projects,
  conversations,
  onChange,
  onStartChat,
  onOpenConversation,
}: Props) {
  const [editing, setEditing] = useState<Project | "new" | null>(null);
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");

  function openForm(project: Project | "new") {
    setEditing(project);
    setName(project === "new" ? "" : project.name);
    setInstructions(project === "new" ? "" : project.instructions);
  }

  function submit(event: FormEvent) {
    event.preventDefault();

    const cleanName = name.trim().slice(0, 60);
    if (!cleanName) return;

    const cleanInstructions = instructions.trim().slice(0, MAX_INSTRUCTIONS);

    if (editing && editing !== "new") {
      onChange(
        projects.map((p) =>
          p.id === editing.id ? { ...p, name: cleanName, instructions: cleanInstructions } : p
        )
      );
    } else {
      onChange([
        { id: newId("p"), name: cleanName, instructions: cleanInstructions, createdAt: Date.now() },
        ...projects,
      ]);
    }

    setEditing(null);
  }

  function remove(project: Project) {
    if (!window.confirm(`Supprimer le projet « ${project.name} » ?`)) return;
    onChange(projects.filter((p) => p.id !== project.id));
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Projets</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-white/50">
              Un projet regroupe des conversations autour d&apos;un même sujet (une offre, un client, une
              campagne) avec des instructions que NL Agent suit à chaque message.
            </p>
          </div>

          <button
            type="button"
            onClick={() => openForm("new")}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-brand-600"
          >
            <IconPlus className="h-4 w-4" />
            <span className="hidden sm:inline">Nouveau projet</span>
            <span className="sm:hidden">Nouveau</span>
          </button>
        </div>

        {editing && (
          <form
            onSubmit={submit}
            className="mt-6 space-y-4 rounded-2xl border border-white/10 bg-surface p-5"
          >
            <div>
              <label htmlFor="project-name" className="text-sm font-medium text-white/80">
                Nom du projet
              </label>
              <input
                id="project-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
                autoFocus
                placeholder="Ex. Lancement formation Mai"
                className="mt-2 w-full rounded-xl border border-white/10 bg-ink px-4 py-3 text-[16px] text-white outline-none placeholder:text-white/30 focus:border-brand-500"
              />
            </div>

            <div>
              <label htmlFor="project-instructions" className="text-sm font-medium text-white/80">
                Instructions <span className="font-normal text-white/40">(facultatif)</span>
              </label>
              <textarea
                id="project-instructions"
                value={instructions}
                onChange={(event) => setInstructions(event.target.value.slice(0, MAX_INSTRUCTIONS))}
                rows={5}
                placeholder="Ex. Tu t'adresses à des entrepreneurs d'Afrique francophone. Ton chaleureux, tutoiement, réponses courtes."
                className="mt-2 w-full resize-y rounded-xl border border-white/10 bg-ink px-4 py-3 text-[16px] leading-6 text-white outline-none placeholder:text-white/30 focus:border-brand-500"
              />
              <p className="mt-1 text-right text-xs text-white/30">
                {instructions.length}/{MAX_INSTRUCTIONS}
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl px-4 py-2.5 text-sm text-white/70 transition hover:bg-white/5 hover:text-white"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={!name.trim()}
                className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-brand-600 disabled:opacity-40"
              >
                {editing === "new" ? "Créer le projet" : "Enregistrer"}
              </button>
            </div>
          </form>
        )}

        {projects.length === 0 && !editing ? (
          <div className="mt-10 flex flex-col items-center rounded-3xl border border-dashed border-white/10 px-6 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500/10 text-brand-400">
              <IconFolder className="h-6 w-6" />
            </span>
            <p className="mt-4 text-[17px] font-medium text-white">Aucun projet pour le moment</p>
            <p className="mt-1 max-w-sm text-sm leading-6 text-white/50">
              Créez un projet pour garder le contexte d&apos;un sujet et retrouver vos conversations au
              même endroit.
            </p>
            <button
              type="button"
              onClick={() => openForm("new")}
              className="mt-5 rounded-xl bg-white px-4 py-2.5 text-sm font-medium text-ink transition hover:bg-white/90"
            >
              Créer mon premier projet
            </button>
          </div>
        ) : (
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {projects.map((project) => {
              const related = conversations.filter((c) => c.projectId === project.id);

              return (
                <article
                  key={project.id}
                  className="flex flex-col rounded-2xl border border-white/10 bg-surface p-5 transition hover:border-white/20"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-400">
                        <IconFolder className="h-5 w-5" />
                      </span>
                      <h2 className="truncate text-[16px] font-semibold text-white">{project.name}</h2>
                    </div>

                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => openForm(project)}
                        aria-label={`Modifier ${project.name}`}
                        className="rounded-lg p-2 text-white/40 transition hover:bg-white/5 hover:text-white"
                      >
                        <IconEdit className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(project)}
                        aria-label={`Supprimer ${project.name}`}
                        className="rounded-lg p-2 text-white/40 transition hover:bg-red-500/10 hover:text-red-300"
                      >
                        <IconTrash className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 line-clamp-3 min-h-[3.75rem] text-sm leading-5 text-white/50">
                    {project.instructions || "Aucune instruction : NL Agent répond normalement."}
                  </p>

                  {related.length > 0 && (
                    <ul className="mt-3 space-y-1">
                      {related.slice(0, 3).map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => onOpenConversation(c.id)}
                            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-white/60 transition hover:bg-white/5 hover:text-white"
                          >
                            <IconChat className="h-4 w-4 shrink-0" />
                            <span className="truncate">{c.title}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <button
                    type="button"
                    onClick={() => onStartChat(project.id)}
                    className="mt-4 rounded-xl border border-white/10 px-4 py-2.5 text-sm font-medium text-white transition hover:border-brand-400/60 hover:bg-white/5"
                  >
                    Discuter dans ce projet
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
