"use client";

import {
  FormEvent,
  KeyboardEvent,
  ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { DashboardTopbar } from "@/components/dashboard/topbar";

type ApiMessage = {
  id: string;
  direction: "INBOUND" | "OUTBOUND";
  content: string | null;
  createdAt: string;
};

type Conversation = {
  id: string;
  status: "OPEN" | "PENDING" | "CLOSED";
  updatedAt: string;
  contact: {
    id: string;
    name: string | null;
    email: string | null;
    phone: string | null;
    visitorId: string | null;
  };
  channel: { id: string; name: string };
  messages: ApiMessage[];
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

const MAX_LENGTH = 2000;

const SUGGESTIONS = [
  "Présente-toi à un nouveau prospect",
  "Quels services proposez-vous ?",
  "Hello, what are your prices?",
  "Je veux parler à un conseiller",
];

/* =========================================================
   Rendu texte simplifié : gras, listes, retours à la ligne
   ========================================================= */

function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={index} className="font-semibold text-white">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={index}>{part}</span>
    )
  );
}

function FormattedText({ content }: { content: string }) {
  const blocks = content.split(/\n{2,}/);

  return (
    <div className="space-y-3">
      {blocks.map((block, blockIndex) => {
        const lines = block.split("\n");
        const isBullets = lines.every((l) => /^\s*[-*•]\s+/.test(l));
        const isNumbered = lines.every((l) => /^\s*\d+[.)]\s+/.test(l));

        if (isBullets) {
          return (
            <ul key={blockIndex} className="list-disc space-y-1 pl-5">
              {lines.map((l, i) => (
                <li key={i}>{renderInline(l.replace(/^\s*[-*•]\s+/, ""))}</li>
              ))}
            </ul>
          );
        }

        if (isNumbered) {
          return (
            <ol key={blockIndex} className="list-decimal space-y-1 pl-5">
              {lines.map((l, i) => (
                <li key={i}>{renderInline(l.replace(/^\s*\d+[.)]\s+/, ""))}</li>
              ))}
            </ol>
          );
        }

        return (
          <p key={blockIndex} className="whitespace-pre-wrap">
            {renderInline(block)}
          </p>
        );
      })}
    </div>
  );
}

/* =========================================================
   Petits éléments d'interface
   ========================================================= */

function Avatar() {
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-500 text-[11px] font-bold text-white shadow-soft">
      NL
    </div>
  );
}

function TypingDots() {
  return (
    <div className="flex h-6 items-center gap-1" aria-label="NL Assistant écrit">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-2 w-2 animate-bounce rounded-full bg-white/40"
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

function formatDate(date: string) {
  const d = new Date(date);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();

  return new Intl.DateTimeFormat("fr-FR", sameDay
    ? { hour: "2-digit", minute: "2-digit" }
    : { day: "2-digit", month: "short" }
  ).format(d);
}

function isTestConversation(conversation: Conversation) {
  return Boolean(conversation.contact.visitorId?.startsWith("dashboard-"));
}

/* =========================================================
   Page
   ========================================================= */

export default function ConversationsPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const selected = conversations.find((c) => c.id === selectedId) || null;
  const readOnly = Boolean(selected && !isTestConversation(selected));

  /* ---------- Chargement de l'historique ---------- */

  const loadConversations = useCallback(async () => {
    try {
      const response = await fetch("/api/conversations", { cache: "no-store" });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Erreur");
      }

      setConversations(result.conversations || []);
    } catch (err) {
      console.error("Load conversations error:", err);
      setError("Impossible de charger l'historique des conversations.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  /* ---------- Sélection d'une conversation ---------- */

  function openConversation(conversation: Conversation) {
    abortRef.current?.abort();
    setSelectedId(conversation.id);
    setError("");
    setSidebarOpen(false);
    setMessages(
      conversation.messages
        .filter((m) => m.content)
        .map((m) => ({
          id: m.id,
          role: m.direction === "INBOUND" ? "user" : "assistant",
          content: m.content as string,
        }))
    );
  }

  function newConversation() {
    abortRef.current?.abort();
    setSelectedId(null);
    setMessages([]);
    setError("");
    setSidebarOpen(false);
    textareaRef.current?.focus();
  }

  /* ---------- Défilement et hauteur du champ de saisie ---------- */

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, sending]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input]);

  /* ---------- Envoi avec réponse en streaming ---------- */

  async function sendMessage(text: string) {
    const content = text.trim();

    if (!content || sending || readOnly) return;

    setError("");
    setInput("");
    setSending(true);

    const userId = `${Date.now()}-user`;
    const assistantId = `${Date.now()}-assistant`;

    setMessages((current) => [
      ...current,
      { id: userId, role: "user", content },
      { id: assistantId, role: "assistant", content: "" },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    let conversationId = selectedId;

    try {
      const response = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: content, conversationId: selectedId }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        let message = "Impossible d'obtenir une réponse de l'agent.";

        try {
          const result = await response.json();
          if (result.error) message = result.error;
        } catch {
          /* corps non JSON */
        }

        throw new Error(message);
      }

      conversationId = response.headers.get("X-Conversation-Id") || conversationId;

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let reply = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        reply += decoder.decode(value, { stream: true });

        setMessages((current) =>
          current.map((m) => (m.id === assistantId ? { ...m, content: reply } : m))
        );
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(
          err instanceof Error && err.message
            ? err.message
            : "Impossible de contacter le serveur. Réessayez."
        );

        setMessages((current) =>
          current.filter((m) => !(m.id === assistantId && m.content === ""))
        );
      }
    } finally {
      setSending(false);
      abortRef.current = null;

      if (conversationId) {
        setSelectedId(conversationId);
      }

      loadConversations();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    sendMessage(input);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      sendMessage(input);
    }
  }

  function stopGeneration() {
    abortRef.current?.abort();
  }

  /* ---------- Affichage ---------- */

  return (
    <>
      <DashboardTopbar title="Conversations" />

      <div className="relative flex h-[calc(100vh-4rem)] overflow-hidden">
        {/* Panneau historique */}
        <aside
          className={`absolute inset-y-0 left-0 z-20 flex w-72 flex-col border-r border-line bg-surface transition-transform lg:static lg:translate-x-0 ${
            sidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="p-3">
            <button
              type="button"
              onClick={newConversation}
              className="flex w-full items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm font-medium text-white transition hover:border-brand-400/60 hover:bg-white/5"
            >
              <span className="text-lg leading-none">+</span>
              Nouvelle conversation
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2 pb-3">
            <p className="px-2 pb-2 pt-1 text-[11px] font-medium uppercase tracking-wide text-white/30">
              Historique
            </p>

            {loadingList ? (
              <p className="px-3 py-2 text-sm text-white/40">Chargement...</p>
            ) : conversations.length === 0 ? (
              <p className="px-3 py-2 text-sm text-white/40">
                Aucune conversation pour le moment.
              </p>
            ) : (
              <ul className="space-y-0.5">
                {conversations.map((conversation) => {
                  const last = conversation.messages[conversation.messages.length - 1];
                  const test = isTestConversation(conversation);
                  const active = conversation.id === selectedId;

                  return (
                    <li key={conversation.id}>
                      <button
                        type="button"
                        onClick={() => openConversation(conversation)}
                        className={`w-full rounded-lg px-3 py-2 text-left transition ${
                          active ? "bg-brand-500/15" : "hover:bg-white/5"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm text-white">
                            {test
                              ? "Test de l'agent"
                              : conversation.contact.name ||
                                conversation.contact.email ||
                                "Prospect"}
                          </p>
                          <span className="shrink-0 text-[10px] text-white/30">
                            {formatDate(conversation.updatedAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-white/40">
                          {last?.content || "Aucun message"}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {sidebarOpen && (
          <button
            type="button"
            aria-label="Fermer l'historique"
            onClick={() => setSidebarOpen(false)}
            className="absolute inset-0 z-10 bg-black/50 lg:hidden"
          />
        )}

        {/* Zone de discussion */}
        <section className="flex min-w-0 flex-1 flex-col bg-ink">
          <div className="flex items-center gap-2 border-b border-line px-4 py-2 lg:hidden">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md px-2 py-1 text-sm text-white/70 hover:bg-white/5"
            >
              ☰ Historique
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto">
            {messages.length === 0 ? (
              <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center px-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-500 text-lg font-bold text-white shadow-soft">
                  NL
                </div>
                <h2 className="mt-5 text-2xl font-semibold text-white">
                  Comment puis-je vous aider ?
                </h2>
                <p className="mt-2 text-sm text-white/50">
                  Testez votre agent comme le ferait un prospect. Il répond en
                  français ou en anglais.
                </p>

                <div className="mt-8 grid w-full gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => sendMessage(suggestion)}
                      className="rounded-xl border border-line px-4 py-3 text-left text-sm text-white/70 transition hover:border-brand-400/60 hover:bg-white/5 hover:text-white"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
                {messages.map((item, index) => {
                  const isLast = index === messages.length - 1;

                  if (item.role === "user") {
                    return (
                      <div key={item.id} className="flex justify-end">
                        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-brand-500 px-4 py-2.5 text-[15px] leading-7 text-white">
                          {item.content}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={item.id} className="group flex gap-3">
                      <Avatar />

                      <div className="min-w-0 flex-1 pt-0.5 text-[15px] leading-7 text-white/85">
                        {item.content ? (
                          <FormattedText content={item.content} />
                        ) : (
                          <TypingDots />
                        )}

                        {item.content && !(sending && isLast) && (
                          <div className="mt-1 opacity-0 transition group-hover:opacity-100">
                            <CopyButton text={item.content} />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Zone de saisie */}
          <div className="px-4 pb-4 pt-2">
            <div className="mx-auto w-full max-w-3xl">
              {error && (
                <div className="mb-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                  {error}
                </div>
              )}

              {readOnly ? (
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-4 text-center sm:flex-row sm:justify-between sm:text-left">
                  <p className="text-sm text-white/60">
                    Conversation d'un prospect : lecture seule.
                  </p>
                  <button
                    type="button"
                    onClick={newConversation}
                    className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-600"
                  >
                    Tester l'agent
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  className="flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 transition focus-within:border-brand-500"
                >
                  <textarea
                    ref={textareaRef}
                    value={input}
                    onChange={(event) => setInput(event.target.value.slice(0, MAX_LENGTH))}
                    onKeyDown={handleKeyDown}
                    rows={1}
                    placeholder="Écrivez votre message..."
                    className="max-h-[200px] min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] text-white outline-none placeholder:text-white/30"
                  />

                  {sending ? (
                    <button
                      type="button"
                      onClick={stopGeneration}
                      aria-label="Arrêter la réponse"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-ink transition hover:bg-white/80"
                    >
                      <span className="h-3 w-3 rounded-sm bg-ink" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim()}
                      aria-label="Envoyer"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-500 text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        className="h-5 w-5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 19V5" />
                        <path d="m5 12 7-7 7 7" />
                      </svg>
                    </button>
                  )}
                </form>
              )}

              <p className="mt-2 text-center text-[11px] text-white/30">
                Entrée pour envoyer · Maj + Entrée pour un retour à la ligne · NL
                Assistant peut faire des erreurs.
              </p>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
