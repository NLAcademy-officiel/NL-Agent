"use client";

import Link from "next/link";
import { FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";

import { FormattedText } from "@/components/chat/formatted-text";
import { Logo } from "@/components/chat/logo";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Réponse du mode simplifié (OpenAI indisponible). */
  simplified?: boolean;
};

const STORAGE_KEY = "nl_agent_public_chat_v1";
const MAX_LENGTH = 2000;

const SUGGESTIONS = [
  "Que peut faire NL Agent pour mon entreprise ?",
  "Comment créer mon agent commercial IA ?",
  "Aide-moi à écrire un message de prospection",
  "Comment fonctionne l'essai gratuit ?",
];

function loadMessages(): Message[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);

    return Array.isArray(parsed)
      ? parsed
          .filter(
            (m) =>
              m &&
              (m.role === "user" || m.role === "assistant") &&
              typeof m.content === "string" &&
              m.content
          )
          .slice(-40)
      : [];
  } catch {
    return [];
  }
}

function saveMessages(messages: Message[]) {
  try {
    if (messages.length === 0) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-40)));
    }
  } catch {
    /* stockage indisponible : la conversation reste en mémoire */
  }
}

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

export default function PublicChat({ loggedIn }: { loggedIn: boolean }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const started = messages.length > 0;

  useEffect(() => {
    setMessages(loadMessages());
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready && !sending) saveMessages(messages);
  }, [messages, sending, ready]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input]);

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || sending) return;

      setError("");
      setInput("");
      setSending(true);

      const userMessage: Message = { id: `${Date.now()}-u`, role: "user", content };
      const assistantId = `${Date.now()}-a`;
      const history = [...messages, userMessage];

      setMessages([...history, { id: assistantId, role: "assistant", content: "" }]);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: history.slice(-20).map((m) => ({ role: m.role, content: m.content })),
          }),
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

          setMessages((current) =>
            current.map((m) => (m.id === assistantId ? { ...m, content: reply, simplified } : m))
          );
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError(
            err instanceof Error && err.message
              ? err.message
              : "Impossible de contacter le serveur. Réessayez."
          );

          setMessages((current) => current.filter((m) => !(m.id === assistantId && !m.content)));
        }
      } finally {
        setSending(false);
        abortRef.current = null;
      }
    },
    [messages, sending]
  );

  function newConversation() {
    abortRef.current?.abort();
    setMessages([]);
    setError("");
    setInput("");
    saveMessages([]);
    textareaRef.current?.focus();
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send(input);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(input);
    }
  }

  const composer = (
    <form
      onSubmit={onSubmit}
      className="flex items-end gap-2 rounded-3xl border border-white/10 bg-surface p-2 shadow-lg shadow-black/20 transition focus-within:border-brand-500"
    >
      <textarea
        ref={textareaRef}
        value={input}
        onChange={(event) => setInput(event.target.value.slice(0, MAX_LENGTH))}
        onKeyDown={onKeyDown}
        rows={1}
        autoFocus
        placeholder="Posez votre question à NL Agent..."
        aria-label="Votre message"
        className="max-h-[200px] min-h-[48px] flex-1 resize-none bg-transparent px-4 py-3 text-[16px] text-white outline-none placeholder:text-white/30"
      />

      {sending ? (
        <button
          type="button"
          onClick={() => abortRef.current?.abort()}
          aria-label="Arrêter la réponse"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-ink transition hover:bg-white/80"
        >
          <span className="h-3 w-3 rounded-sm bg-ink" />
        </button>
      ) : (
        <button
          type="submit"
          disabled={!input.trim()}
          aria-label="Envoyer"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-500 text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-30"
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
  );

  return (
    <div className="flex h-[100dvh] flex-col bg-ink">
      {/* En-tête */}
      <header className="flex h-16 shrink-0 items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-2">
          <Logo size={36} className="h-9 w-9" />
          <span className="text-[15px] font-semibold text-white">NL Agent</span>
        </div>

        <div className="flex items-center gap-1 sm:gap-2">
          {started && (
            <button
              type="button"
              onClick={newConversation}
              className="rounded-xl px-3 py-2 text-sm text-white/70 transition hover:bg-white/5 hover:text-white"
            >
              <span className="mr-1 text-base leading-none">+</span>
              <span className="hidden sm:inline">Nouvelle conversation</span>
              <span className="sm:hidden">Nouvelle</span>
            </button>
          )}

          <Link
            href="/presentation"
            className="hidden rounded-xl px-3 py-2 text-sm text-white/70 transition hover:bg-white/5 hover:text-white md:block"
          >
            Découvrir
          </Link>

          {loggedIn ? (
            <Link
              href="/dashboard"
              className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-600"
            >
              Mon espace
            </Link>
          ) : (
            <>
              <Link
                href="/auth/login"
                className="rounded-xl px-3 py-2 text-sm text-white/80 transition hover:bg-white/5 hover:text-white"
              >
                Se connecter
              </Link>
              <Link
                href="/auth/register"
                className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-600"
              >
                Créer un compte
              </Link>
            </>
          )}
        </div>
      </header>

      {/* Contenu */}
      {!started ? (
        <main className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-16">
          <div className="w-full max-w-2xl text-center">
            <Logo size={168} className="mx-auto h-36 w-36 sm:h-44 sm:w-44" />

            <h1 className="mt-6 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Comment puis-je vous aider ?
            </h1>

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
                  onClick={() => send(suggestion)}
                  className="rounded-full border border-white/10 px-4 py-2 text-sm text-white/60 transition hover:border-brand-400/60 hover:bg-white/5 hover:text-white"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        </main>
      ) : (
        <>
          <div ref={scrollRef} className="flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-3xl space-y-7 px-4 py-6">
              {messages.map((item, index) => {
                const isLast = index === messages.length - 1;

                if (item.role === "user") {
                  return (
                    <div key={item.id} className="flex justify-end">
                      <div className="max-w-[85%] whitespace-pre-wrap rounded-3xl bg-white/[0.07] px-5 py-3 text-[16px] leading-7 text-white">
                        {item.content}
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={item.id} className="group flex gap-3">
                    <Logo size={32} className="mt-0.5 h-8 w-8 shrink-0" />

                    <div className="min-w-0 flex-1 pt-1 text-[16px] leading-7 text-white/85">
                      {item.content ? <FormattedText content={item.content} /> : <TypingDots />}

                      {item.content && !(sending && isLast) && (
                        <div className="mt-1 flex items-center gap-2 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                          <CopyButton text={item.content} />
                          {item.simplified && (
                            <span className="text-xs text-white/30">Mode simplifié</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="shrink-0 px-4 pb-4 pt-2">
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
      )}

      <p className="shrink-0 px-4 pb-3 text-center text-[11px] text-white/30">
        NL Agent peut faire des erreurs. Vérifiez les informations importantes.
      </p>
    </div>
  );
}
