"use client";

import Link from "next/link";
import type { ComponentType } from "react";

import { Logo } from "@/components/chat/logo";
import {
  IconBook,
  IconCard,
  IconGlobe,
  IconImage,
  IconPhone,
  IconUsers,
} from "@/components/chat/icons";

type Connector = {
  name: string;
  description: string;
  status: "active" | "account" | "soon";
  icon: ComponentType<{ className?: string }>;
  /** Pastille de marque affichée à la place de l'icône (logo fourni par le projet). */
  brand?: "nl-agent" | "nlacademy-learn";
  href?: string;
  action?: "code";
};

const CONNECTORS: Connector[] = [
  {
    name: "NL Agent",
    description: "Votre assistant commercial IA : conversations, prospects et base de connaissances.",
    status: "active",
    icon: IconGlobe,
    brand: "nl-agent",
  },
  {
    name: "NLAcademy Learn",
    description:
      "Connectez votre application NLAcademy Learn à NL Agent. Cette connexion n'est pas encore disponible.",
    status: "soon",
    icon: IconBook,
    brand: "nlacademy-learn",
  },
  {
    name: "Photos et fichiers",
    description: "Joignez des photos et des fichiers texte (TXT, CSV, JSON, code) à vos messages.",
    status: "active",
    icon: IconImage,
  },
  {
    name: "Site web",
    description: "Le widget de chat s'installe sur votre site avec un seul bloc de code.",
    status: "active",
    icon: IconGlobe,
    action: "code",
  },
  {
    name: "Base de connaissances",
    description: "Offres, FAQ et tarifs : votre agent répond avec vos informations.",
    status: "account",
    icon: IconBook,
    href: "/dashboard/connaissances",
  },
  {
    name: "Prospects",
    description: "Retrouvez les contacts captés par votre agent et suivez leur avancement.",
    status: "account",
    icon: IconUsers,
    href: "/dashboard/leads",
  },
  {
    name: "Abonnement et paiements",
    description: "Abonnement mensuel de votre espace NL Agent, payé via SasPay.",
    status: "account",
    icon: IconCard,
    href: "/dashboard/abonnement",
  },
  {
    name: "WhatsApp",
    description: "Répondre à vos prospects directement sur WhatsApp.",
    status: "soon",
    icon: IconPhone,
  },
];

const STATUS_LABEL = {
  active: { text: "Disponible", className: "bg-emerald-500/10 text-emerald-300" },
  account: { text: "Avec un compte", className: "bg-brand-500/10 text-brand-300" },
  soon: { text: "Bientôt", className: "bg-white/5 text-white/40" },
} as const;

export function ConnectorsView({
  loggedIn,
  onOpenCode,
}: {
  loggedIn: boolean;
  onOpenCode: () => void;
}) {
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8">
        <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Connecteurs</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-white/50">
          Reliez NL Agent à vos outils et à vos canaux de vente.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {CONNECTORS.map((connector) => {
            const Icon = connector.icon;
            const status = STATUS_LABEL[connector.status];
            const target =
              connector.href && !loggedIn ? "/auth/login" : connector.href;

            return (
              <article
                key={connector.name}
                className="flex flex-col rounded-2xl border border-white/10 bg-surface p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/5 text-white/80">
                    {connector.brand === "nl-agent" ? (
                      <Logo size={28} />
                    ) : connector.brand === "nlacademy-learn" ? (
                      <span className="text-sm font-bold tracking-tight text-brand-300">NL</span>
                    ) : (
                      <Icon className="h-5 w-5" />
                    )}
                  </span>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${status.className}`}>
                    {status.text}
                  </span>
                </div>

                <h2 className="mt-4 text-[16px] font-semibold text-white">{connector.name}</h2>
                <p className="mt-1 flex-1 text-sm leading-6 text-white/50">{connector.description}</p>

                {connector.action === "code" && (
                  <button
                    type="button"
                    onClick={onOpenCode}
                    className="mt-4 self-start rounded-xl border border-white/10 px-4 py-2 text-sm font-medium text-white transition hover:border-brand-400/60 hover:bg-white/5"
                  >
                    Voir le code
                  </button>
                )}

                {target && (
                  <Link
                    href={target}
                    className="mt-4 self-start rounded-xl border border-white/10 px-4 py-2 text-sm font-medium text-white transition hover:border-brand-400/60 hover:bg-white/5"
                  >
                    {loggedIn ? "Ouvrir" : "Se connecter pour l'utiliser"}
                  </Link>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
