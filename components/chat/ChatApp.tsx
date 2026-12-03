"use client";

import Link from "next/link";
import {
  ClipboardEvent,
  DragEvent,
  FormEvent,
  KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { CodeView } from "@/components/chat/CodeView";
import { ConnectorsView } from "@/components/chat/ConnectorsView";
import { FormattedText } from "@/components/chat/formatted-text";
import {
  IconArrowUp,
  IconChat,
  IconClose,
  IconCode,
  IconFile,
  IconFolder,
  IconImage,
  IconMenu,
  IconPaperclip,
  IconPlug,
  IconPlus,
  IconTrash,
} from "@/components/chat/icons";
import { Logo } from "@/components/chat/logo";
import { ProjectsView } from "@/components/chat/ProjectsView";
import {
  ACCEPT_ATTRIBUTE,
  MAX_ATTACHMENTS,
  processFile,
} from "@/lib/chat/attachments";
import {
  loadConversations,
  loadProjects,
  newId,
  saveConversations,
  saveProjects,
  type Attachment,
  type ChatMessage,
  type Conversation,
  type Project,
} from "@/lib/chat/storage";

type View = "chat" | "projects" | "code" | "connectors";

const MAX_LENGTH = 2000;

const SUGGESTIONS = [
  "Que peut faire NL Agent pour mon entreprise ?",
  "Comment créer mon agent commercial IA ?",
  "Aide-moi à écrire un message de prospection",
  "Comment fonctionne l'essai gratuit ?",
];

/* ------------------------------------------------------------------ */
/* Petits composants                                                   */
/* ------------------------------------------------------------------ */

function TypingDots() {
  return (
    <div className="flex h-7 items-center gap-1" aria-label="NL Agent écrit">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-2 w-2 animate-bounce rounded-full bg-brand-400/70"
          style={{ animationDelay: `${i * 0.15}s` }}
        />
      ))}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* presse-papiers indisponible */
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="rounded-md px-2 py-1 text-xs text-white/40 transition hover:bg-white/5 hover:text-white"
    >
      {copied ? "Copié ✓" : "Copier"}
    </button>
  );
}

function AttachmentChip({
  attachment,
  onRemove,
}: {
  attachment: Attachment;
  onRemove?: () => void;
}) {
  const isImage = attachment.kind === "image" && attachment.dataUrl;

  return (
    <div className="group/chip relative">
      {isImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={attachment.dataUrl}
          alt={attachment.name}
          className="h-16 w-16 rounded-xl border border-white/10 object-cover"
        />
      ) : (
        <div className="flex h-16 max-w-[200px] items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3">
          {attachment.kind === "image" ? (
            <IconImage className="h-5 w-5 shrink-0 text-brand-400" />
          ) : (
            <IconFile className="h-5 w-5 shrink-0 text-brand-400" />
          )}
          <span className="truncate text-xs text-white/70">{attachment.name}</span>
        </div>
      )}

      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Retirer ${attachment.name}`}
          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-ink shadow transition hover:bg-white/80"
        >
          <IconClose className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

type PayloadAttachment =
  | { kind: "image"; name: string; dataUrl: string }
  | { kind: "text"; name: string; text: string };

/** Prépare l'historique envoyé à l'API : 4 images récentes au maximum. */
function buildPayload(history: ChatMessage[]) {
  let imageBudget = MAX_ATTACHMENTS;

  return history
    .slice(-20)
    .reverse()
    .map((m) => {
      const attachments = (m.attachments ?? []).flatMap<PayloadAttachment>((a) => {
        if (a.kind === "image" && a.dataUrl) {
          if (imageBudget <= 0) return [];
          imageBudget -= 1;
          return [{ kind: "image", name: a.name, dataUrl: a.dataUrl }];
        }

        if (a.kind === "text" && a.text) {
          return [{ kind: "text", name: a.name, text: a.text }];
        }

        return [];
      });

      return {
        role: m.role,
        content: m.content,
        attachments: attachments.length > 0 ? attachments : undefined,
      };
    })
    .reverse();
}

/* ------------------------------------------------------------------ */
/* Application                                                         */
/* ------------------------------------------------------------------ */

export default function ChatApp({ loggedIn }: { loggedIn: boolean }) {
  const [view, setView] = useState<View>("chat");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);

  const [input, setInput] = useState("");
  const [pending, setPending] = useState<Attachment[]>([]);
  const [processing, setProcessing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const active = conversations.find((c) => c.id === activeId) ?? null;
  const messages = active?.messages ?? [];
  const started = messages.length > 0;
  const currentProjectId = active ? active.projectId : activeProjectId ?? undefined;
  const currentProject = projects.find((p) => p.id === currentProjectId) ?? null;

  /* Chargement initial */
  useEffect(() => {
    setConversations(loadConversations());
    setProjects(loadProjects());
    setReady(true);
  }, []);

  /* Sauvegarde (pas pendant le streaming) */
  useEffect(() => {
    if (ready && !sending) saveConversations(conversations);
  }, [conversations, sending, ready]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input, view]);

  /* ---------------------------------------------------------------- */
  /* Pièces jointes                                                    */
  /* ---------------------------------------------------------------- */

  const addFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;

      const room = MAX_ATTACHMENTS - pending.length;

      if (room <= 0) {
        setError(`Vous pouvez joindre ${MAX_ATTACHMENTS} éléments au maximum par message.`);
        return;
      }

      setError("");
      setProcessing(true);

      const added: Attachment[] = [];
      let firstError = "";

      for (const file of files.slice(0, room)) {
        try {
          added.push(await processFile(file));
        } catch (err) {
          if (!firstError) {
            firstError = err instanceof Error ? err.message : "Impossible d'ajouter ce fichier.";
          }
        }
      }

      if (files.length > room && !firstError) {
        firstError = `Seuls ${MAX_ATTACHMENTS} éléments peuvent être joints par message.`;
      }

      setPending((current) => [...current, ...added].slice(0, MAX_ATTACHMENTS));
      setError(firstError);
      setProcessing(false);
    },
    [pending.length]
  );

  function onPickFiles(files: FileList | null, reset: () => void) {
    if (files) void addFiles(Array.from(files));
    reset();
    setMenuOpen(false);
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(event.clipboardData.files);

    if (files.length > 0) {
      event.preventDefault();
      void addFiles(files);
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);

    if (view === "chat") void addFiles(Array.from(event.dataTransfer.files));
  }

  /* ---------------------------------------------------------------- */
  /* Envoi                                                             */
  /* ---------------------------------------------------------------- */

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();

      if ((!content && pending.length === 0) || sending || processing) return;

      setError("");
      setInput("");

      const attachments = pending;
      setPending([]);
      setSending(true);

      const userMessage: ChatMessage = {
        id: newId("m"),
        role: "user",
        content,
        attachments: attachments.length > 0 ? attachments : undefined,
      };
      const assistantId = newId("m");

      const existing = activeId ? conversations.find((c) => c.id === activeId) : undefined;
      const conversationId = existing?.id ?? newId("c");
      const projectId = existing ? existing.projectId : activeProjectId ?? undefined;
      const history = [...(existing?.messages ?? []), userMessage];
      const title =
        existing?.title ?? (content || attachments[0]?.name || "Conversation").slice(0, 48);
      const instructions = projects.find((p) => p.id === projectId)?.instructions ?? "";

      setConversations((current) => [
        {
          id: conversationId,
          title,
          projectId,
          messages: [...history, { id: assistantId, role: "assistant", content: "" }],
          updatedAt: Date.now(),
        },
        ...current.filter((c) => c.id !== conversationId),
      ]);
      setActiveId(conversationId);
      setView("chat");

      const patchAssistant = (patch: Partial<ChatMessage>) =>
        setConversations((current) =>
          current.map((c) =>
            c.id === conversationId
              ? { ...c, messages: c.messages.map((m) => (m.id === assistantId ? { ...m, ...patch } : m)) }
              : c
          )
        );

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: buildPayload(history), instructions }),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          let message = "Impossible d'obtenir une réponse. Réessayez.";

          try {
            const result = await response.json();
            if (result.error) message = result.error;
          } catch {
            /* corps non JSON */
          }

          throw new Error(message);
        }

        const simplified = response.headers.get("X-NL-Mode") === "fallback";
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let reply = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          reply += decoder.decode(value, { stream: true });
          patchAssistant({ content: reply, simplified });
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError(
            err instanceof Error && err.message
              ? err.message
              : "Impossible de contacter le serveur. Réessayez."
          );
        }
      } finally {
        // Retire la réponse vide (erreur ou arrêt immédiat).
        setConversations((current) =>
          current.map((c) =>
            c.id === conversationId
              ? { ...c, messages: c.messages.filter((m) => !(m.id === assistantId && !m.content)) }
              : c
          )
        );
        setSending(false);
        abortRef.current = null;
      }
    },
    [pending, sending, processing, activeId, conversations, activeProjectId, projects]
  );

  /* ---------------------------------------------------------------- */
  /* Navigation                                                        */
  /* ---------------------------------------------------------------- */

  function resetComposer() {
    setInput("");
    setPending([]);
    setError("");
    setMenuOpen(false);
  }

  function newChat(projectId: string | null = null) {
    abortRef.current?.abort();
    setActiveId(null);
    setActiveProjectId(projectId);
    resetComposer();
    setView("chat");
    setSidebarOpen(false);
    setTimeout(() => textareaRef.current?.focus(), 0);
  }

  function openConversation(id: string) {
    abortRef.current?.abort();
    setActiveId(id);
    resetComposer();
    setView("chat");
    setSidebarOpen(false);
  }

  function goTo(next: View) {
    setView(next);
    setSidebarOpen(false);
  }

  function removeConversation(id: string) {
    if (!window.confirm("Supprimer cette conversation ?")) return;

    if (id === activeId) {
      abortRef.current?.abort();
      setActiveId(null);
    }

    setConversations((current) => current.filter((c) => c.id !== id));
  }

  function changeProjects(next: Project[]) {
    setProjects(next);
    saveProjects(next);

    // Les conversations d'un projet supprimé deviennent des conversations libres.
    setConversations((current) =>
      current.map((c) => (c.projectId && !next.some((p) => p.id === c.projectId) ? { ...c, projectId: undefined } : c))
    );
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(input);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(input);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Zone de saisie                                                    */
  /* ---------------------------------------------------------------- */

  const canSend = (input.trim().length > 0 || pending.length > 0) && !processing;

  const composer = (
    <form
      onSubmit={onSubmit}
      className={`rounded-3xl border bg-surface p-3 shadow-lg shadow-black/20 transition focus-within:border-brand-500 ${
        dragging ? "border-brand-400 bg-brand-500/5" : "border-white/10"
      }`}
    >
      {(pending.length > 0 || processing) && (
        <div className="flex flex-wrap items-center gap-3 px-1 pb-3 pt-1">
          {pending.map((attachment) => (
            <AttachmentChip
              key={attachment.id}
              attachment={attachment}
              onRemove={() => setPending((current) => current.filter((a) => a.id !== attachment.id))}
            />
          ))}
          {processing && <span className="text-xs text-white/40">Préparation…</span>}
        </div>
      )}

      <textarea
        ref={textareaRef}
        value={input}
        onChange={(event) => setInput(event.target.value.slice(0, MAX_LENGTH))}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        rows={1}
        autoFocus
        placeholder={
          currentProject ? `Écrire dans « ${currentProject.name} »…` : "Posez votre question à NL Agent..."
        }
        aria-label="Votre message"
        className="max-h-[200px] min-h-[44px] w-full resize-none bg-transparent px-2 py-2 text-[16px] leading-6 text-white outline-none placeholder:text-white/30"
      />

      <div className="flex items-center justify-between pt-1">
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label="Ajouter une photo ou un fichier"
            aria-expanded={menuOpen}
            className="flex h-10 w-10 items-center justify-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <IconPlus className="h-5 w-5" />
          </button>

          {menuOpen && (
            <>
              <button
                type="button"
                aria-label="Fermer le menu"
                className="fixed inset-0 z-10 cursor-default"
                onClick={() => setMenuOpen(false)}
              />
              <div className="absolute bottom-12 left-0 z-20 w-60 overflow-hidden rounded-2xl border border-white/10 bg-[#121827] p-1.5 shadow-2xl">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-white/85 transition hover:bg-white/5"
                >
                  <IconImage className="h-5 w-5 text-white/60" />
                  Ajouter une photo
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-white/85 transition hover:bg-white/5"
                >
                  <IconPaperclip className="h-5 w-5 text-white/60" />
                  Ajouter un fichier
                </button>
              </div>
            </>
          )}

          <input
            ref={photoInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={(event) =>
              onPickFiles(event.target.files, () => {
                event.target.value = "";
              })
            }
          />
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            multiple
            hidden
            onChange={(event) =>
              onPickFiles(event.target.files, () => {
                event.target.value = "";
              })
            }
          />
        </div>

        {sending ? (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            aria-label="Arrêter la réponse"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-ink transition hover:bg-white/80"
          >
            <span className="h-3 w-3 rounded-sm bg-ink" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!canSend}
            aria-label="Envoyer"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-500 text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <IconArrowUp className="h-5 w-5" />
          </button>
        )}
      </div>
    </form>
  );

  /* ---------------------------------------------------------------- */
  /* Menu latéral                                                      */
  /* ---------------------------------------------------------------- */

  const navItems: { id: View; label: string; icon: typeof IconChat }[] = [
    { id: "projects", label: "Projets", icon: IconFolder },
    { id: "code", label: "Code", icon: IconCode },
    { id: "connectors", label: "Connecteurs", icon: IconPlug },
  ];

  const sidebar = (
    <aside
      className={`fixed inset-y-0 left-0 z-40 flex w-[290px] flex-col border-r border-white/5 bg-[#0c111b] transition-transform duration-200 md:static md:z-auto md:translate-x-0 ${
        sidebarOpen ? "translate-x-0" : "-translate-x-full"
      }`}
    >
      <div className="flex h-16 shrink-0 items-center justify-between px-4">
        <button type="button" onClick={() => newChat()} className="flex items-center gap-2.5">
          <Logo size={34} className="h-[34px] w-[34px]" />
          <span className="text-[17px] font-semibold tracking-tight text-white">NL Agent</span>
        </button>

        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Fermer le menu"
          className="rounded-lg p-2 text-white/50 transition hover:bg-white/5 hover:text-white md:hidden"
        >
          <IconClose className="h-5 w-5" />
        </button>
      </div>

      <div className="px-3">
        <button
          type="button"
          onClick={() => newChat()}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium text-white transition hover:bg-white/5"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-500 text-white">
            <IconPlus className="h-4 w-4" />
          </span>
          Nouvelle conversation
        </button>

        <nav className="mt-1 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = view === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => goTo(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition ${
                  isActive ? "bg-white/[0.07] text-white" : "text-white/70 hover:bg-white/5 hover:text-white"
                }`}
              >
                <Icon className="h-5 w-5" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-5 flex min-h-0 flex-1 flex-col px-3">
        <p className="px-3 pb-2 text-xs font-medium uppercase tracking-wide text-white/35">Récents</p>

        <div className="-mx-1 flex-1 space-y-0.5 overflow-y-auto px-1 pb-3">
          {conversations.length === 0 ? (
            <p className="px-3 py-2 text-sm leading-5 text-white/35">
              Vos conversations apparaîtront ici. Elles restent sur cet appareil.
            </p>
          ) : (
            conversations.map((conversation) => {
              const isActive = view === "chat" && conversation.id === activeId;
              const projectName = projects.find((p) => p.id === conversation.projectId)?.name;

              return (
                <div
                  key={conversation.id}
                  className={`group flex items-center rounded-xl transition ${
                    isActive ? "bg-white/[0.07]" : "hover:bg-white/5"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openConversation(conversation.id)}
                    className="min-w-0 flex-1 px-3 py-2 text-left"
                  >
                    <span
                      className={`block truncate text-[14.5px] ${
                        isActive ? "text-white" : "text-white/75 group-hover:text-white"
                      }`}
                    >
                      {conversation.title}
                    </span>
                    {projectName && (
                      <span className="block truncate text-xs text-white/35">{projectName}</span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => removeConversation(conversation.id)}
                    aria-label={`Supprimer ${conversation.title}`}
                    className="mr-1.5 rounded-lg p-1.5 text-white/30 transition hover:bg-red-500/10 hover:text-red-300 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
                  >
                    <IconTrash className="h-4 w-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="shrink-0 space-y-2 border-t border-white/5 p-3">
        {loggedIn ? (
          <Link
            href="/dashboard"
            className="flex items-center justify-center rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-brand-600"
          >
            Mon espace
          </Link>
        ) : (
          <>
            <Link
              href="/auth/register"
              className="flex items-center justify-center rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-brand-600"
            >
              Créer un compte
            </Link>
            <Link
              href="/auth/login"
              className="flex items-center justify-center rounded-xl px-4 py-2.5 text-sm text-white/80 transition hover:bg-white/5 hover:text-white"
            >
              Se connecter
            </Link>
          </>
        )}

        <Link
          href="/presentation"
          className="block px-2 pt-1 text-center text-xs text-white/35 transition hover:text-white/70"
        >
          Découvrir NL Agent
        </Link>
      </div>
    </aside>
  );

  /* ---------------------------------------------------------------- */
  /* Contenu principal                                                 */
  /* ---------------------------------------------------------------- */

  const viewTitle =
    view === "projects"
      ? "Projets"
      : view === "code"
        ? "Code"
        : view === "connectors"
          ? "Connecteurs"
          : active?.title ?? "";

  let content: JSX.Element;

  if (view === "projects") {
    content = (
      <ProjectsView
        projects={projects}
        conversations={conversations}
        onChange={changeProjects}
        onStartChat={(id) => newChat(id)}
        onOpenConversation={openConversation}
      />
    );
  } else if (view === "code") {
    content = <CodeView loggedIn={loggedIn} />;
  } else if (view === "connectors") {
    content = <ConnectorsView loggedIn={loggedIn} onOpenCode={() => setView("code")} />;
  } else if (!started) {
    content = (
      <main className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-10">
        <div className="w-full max-w-2xl text-center">
          <Logo size={168} className="mx-auto h-32 w-32 sm:h-44 sm:w-44" />

          <h1 className="mt-6 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Comment puis-je vous aider ?
          </h1>

          {currentProject && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-brand-400/30 bg-brand-500/10 py-1 pl-3 pr-1.5 text-sm text-brand-200">
              <IconFolder className="h-4 w-4" />
              {currentProject.name}
              <button
                type="button"
                onClick={() => setActiveProjectId(null)}
                aria-label="Quitter le projet"
                className="rounded-full p-1 transition hover:bg-white/10"
              >
                <IconClose className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="mt-8 text-left">{composer}</div>

          {error && (
            <p className="mt-3 text-sm text-red-300" role="alert">
              {error}
            </p>
          )}

          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => void send(suggestion)}
                className="rounded-full border border-white/10 px-4 py-2 text-sm text-white/60 transition hover:border-brand-400/60 hover:bg-white/5 hover:text-white"
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>
      </main>
    );
  } else {
    content = (
      <>
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl space-y-7 px-4 py-6">
            {messages.map((item, index) => {
              const isLast = index === messages.length - 1;

              if (item.role === "user") {
                return (
                  <div key={item.id} className="flex flex-col items-end gap-2">
                    {item.attachments && item.attachments.length > 0 && (
                      <div className="flex max-w-[85%] flex-wrap justify-end gap-2">
                        {item.attachments.map((attachment) => (
                          <AttachmentChip key={attachment.id} attachment={attachment} />
                        ))}
                      </div>
                    )}

                    {item.content && (
                      <div className="max-w-[85%] whitespace-pre-wrap rounded-3xl bg-white/[0.07] px-5 py-3 text-[16px] leading-7 text-white">
                        {item.content}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div key={item.id} className="group flex gap-3">
                  <Logo size={32} className="mt-0.5 h-8 w-8 shrink-0" />

                  <div className="min-w-0 flex-1 pt-1 text-[16px] leading-7 text-white/85">
                    {item.content ? <FormattedText content={item.content} /> : <TypingDots />}

                    {item.content && !(sending && isLast) && (
                      <div className="mt-1 flex items-center gap-2 opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
                        <CopyButton text={item.content} />
                        {item.simplified && <span className="text-xs text-white/30">Mode simplifié</span>}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="shrink-0 px-4 pb-2 pt-2">
          <div className="mx-auto w-full max-w-3xl">
            {error && (
              <div
                role="alert"
                className="mb-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300"
              >
                {error}
              </div>
            )}

            {composer}
          </div>
        </div>
      </>
    );
  }

  return (
    <div
      className="flex h-[100dvh] bg-ink"
      onDragOver={(event) => {
        if (view === "chat") {
          event.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragging(false);
      }}
      onDrop={onDrop}
    >
      {sidebar}

      {sidebarOpen && (
        <button
          type="button"
          aria-label="Fermer le menu"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
        />
      )}

      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-2 px-3 sm:px-5">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Ouvrir le menu"
            className="rounded-xl p-2 text-white/70 transition hover:bg-white/5 hover:text-white md:hidden"
          >
            <IconMenu className="h-6 w-6" />
          </button>

          <div className="min-w-0 flex-1">
            {viewTitle ? (
              <p className="truncate text-[15px] font-medium text-white/80">{viewTitle}</p>
            ) : (
              <p className="flex items-center gap-2 text-[15px] font-medium text-white/80 md:hidden">
                <Logo size={26} className="h-[26px] w-[26px]" />
                NL Agent
              </p>
            )}
          </div>

          {view === "chat" && started && (
            <button
              type="button"
              onClick={() => newChat(currentProjectId ?? null)}
              className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm text-white/70 transition hover:bg-white/5 hover:text-white"
            >
              <IconPlus className="h-4 w-4" />
              <span className="hidden sm:inline">Nouvelle conversation</span>
            </button>
          )}
        </header>

        {content}

        {view === "chat" && (
          <p className="shrink-0 px-4 pb-3 text-center text-[11px] text-white/30">
            NL Agent peut faire des erreurs. Vérifiez les informations importantes.
          </p>
        )}

        {dragging && view === "chat" && (
          <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-3xl border-2 border-dashed border-brand-400/70 bg-ink/80 text-lg font-medium text-brand-200">
            Déposez vos photos ou fichiers ici
          </div>
        )}
      </div>
    </div>
  );
}
