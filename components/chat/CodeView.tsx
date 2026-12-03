"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { CodeBlock } from "@/components/chat/CodeBlock";

export function CodeView({ loggedIn }: { loggedIn: boolean }) {
  const [origin, setOrigin] = useState("https://nl-agent.vercel.app");
  const [widgetId, setWidgetId] = useState("");
  const [autoFilled, setAutoFilled] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  // Pour un utilisateur connecté, l'identifiant du widget est rempli automatiquement.
  useEffect(() => {
    if (!loggedIn) return;
    let cancelled = false;

    fetch("/api/widget")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.widgetId === "string") {
          setWidgetId(data.widgetId);
          setAutoFilled(true);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [loggedIn]);

  const id = widgetId.trim() || "VOTRE_WIDGET_ID";

  const snippet = `<script
  src="${origin}/widget.js"
  data-widget-id="${id}"
  data-api-url="${origin}/api/public-chat"
  defer
></script>`;

  const curl = `curl -N ${origin}/api/chat \\
  -H "Content-Type: application/json" \\
  -d '{"messages":[{"role":"user","content":"Bonjour, que fait NL Agent ?"}]}'`;

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-8">
        <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Code</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-white/50">
          Installez votre agent sur votre site en collant un seul bloc de code, ou appelez-le depuis vos
          propres outils.
        </p>

        <section className="mt-8">
          <h2 className="text-[17px] font-semibold text-white">Widget pour votre site web</h2>
          <p className="mt-1 text-sm leading-6 text-white/50">
            Collez ce code juste avant la balise{" "}
            <code className="rounded bg-white/10 px-1.5 py-0.5 text-[13px] text-white/80">&lt;/body&gt;</code>{" "}
            de vos pages.
          </p>

          <label htmlFor="widget-id" className="mt-5 block text-sm font-medium text-white/80">
            Identifiant du widget
          </label>
          <input
            id="widget-id"
            value={widgetId}
            onChange={(event) => {
              setWidgetId(event.target.value);
              setAutoFilled(false);
            }}
            placeholder="Collez votre identifiant"
            autoComplete="off"
            spellCheck={false}
            className="mt-2 w-full rounded-xl border border-white/10 bg-surface px-4 py-3 text-[16px] text-white outline-none placeholder:text-white/30 focus:border-brand-500"
          />

          <p className="mt-2 text-xs text-white/40">
            {autoFilled ? (
              "Identifiant récupéré depuis votre compte."
            ) : loggedIn ? (
              "Votre identifiant se remplit automatiquement dès que votre espace est prêt."
            ) : (
              <>
                L&apos;identifiant est créé avec votre compte.{" "}
                <Link href="/auth/register" className="text-brand-400 hover:underline">
                  Créer un compte
                </Link>{" "}
                ou{" "}
                <Link href="/auth/login" className="text-brand-400 hover:underline">
                  se connecter
                </Link>
                .
              </>
            )}
          </p>

          <div className="mt-4">
            <CodeBlock code={snippet} label="HTML" />
          </div>
        </section>

        <section className="mt-10">
          <h2 className="text-[17px] font-semibold text-white">Appeler l&apos;assistant depuis votre code</h2>
          <p className="mt-1 text-sm leading-6 text-white/50">
            L&apos;assistant public répond en streaming. Limite : 12 messages par minute.
          </p>

          <div className="mt-4">
            <CodeBlock code={curl} label="Terminal" />
          </div>
        </section>
      </div>
    </div>
  );
}
