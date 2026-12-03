"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { BILLING_PLANS, type BillingPlanName } from "@/lib/billing/plans";

type PlanCard = {
  name: BillingPlanName;
  description: string;
  features: string[];
  recommended: boolean;
};

const PLAN_DETAILS: PlanCard[] = [
  {
    name: "Starter",
    description: "Pour démarrer avec un assistant IA professionnel.",
    features: [
      "1 agent IA",
      "Gestion des prospects",
      "Conversations avec les visiteurs",
      "Base de connaissances",
    ],
    recommended: false,
  },
  {
    name: "Pro",
    description: "Pour les entreprises qui veulent automatiser leur relation client.",
    features: [
      "Agent IA avancé",
      "Gestion des prospects",
      "Conversations",
      "Base de connaissances",
      "Statistiques",
      "Automatisation commerciale",
    ],
    recommended: true,
  },
  {
    name: "Business",
    description: "Pour les entreprises qui veulent exploiter pleinement NL Agent.",
    features: [
      "Agent IA professionnel",
      "Gestion avancée des prospects",
      "Conversations",
      "Base de connaissances avancée",
      "Statistiques avancées",
      "Automatisation commerciale",
      "Support prioritaire",
    ],
    recommended: false,
  },
];

type Access = {
  allowed: boolean;
  reason: "active" | "trial" | "expired" | "none";
  planName: string | null;
  expiresAt: string | null;
};

function formatDate(date: string) {
  return new Date(date).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function formatPrice(value: number) {
  return value.toLocaleString("fr-FR").replace(/ /g, " ");
}

export default function AbonnementPage() {
  const [access, setAccess] = useState<Access | null>(null);
  const [hasSubscription, setHasSubscription] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [returned, setReturned] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/subscription/status", { cache: "no-store" });
      const data = await response.json();

      if (response.ok) {
        setAccess(data.access ?? null);
        setHasSubscription(Boolean(data.hasSubscription));
      }
    } catch {
      /* l'affichage des offres reste possible */
    } finally {
      setLoading(false);
    }
  }, []);

  const syncPayment = useCallback(async () => {
    setChecking(true);
    setError("");

    try {
      const response = await fetch("/api/subscription/sync", { method: "POST" });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Impossible de vérifier le paiement pour le moment.");
        return;
      }

      setAccess(data.access ?? null);

      if (data.activated) {
        setHasSubscription(true);
        setNotice("Paiement confirmé : votre abonnement est activé. Merci !");
      } else {
        setNotice(
          "Paiement pas encore confirmé. Si vous venez de payer, patientez quelques instants puis vérifiez à nouveau."
        );
      }
    } catch {
      setError("Impossible de vérifier le paiement pour le moment.");
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    const comingBack = new URLSearchParams(window.location.search).get("paiement") === "retour";

    setReturned(comingBack);

    void loadStatus().then(() => {
      if (comingBack) void syncPayment();
    });
  }, [loadStatus, syncPayment]);

  async function handlePay(planName: string) {
    setBusy(`pay:${planName}`);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/subscription/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planName }),
      });
      const data = await response.json();

      if (!response.ok || !data.checkoutUrl) {
        setError(data.error || "Impossible de lancer le paiement.");
        setBusy(null);
        return;
      }

      window.location.href = data.checkoutUrl;
    } catch {
      setError("Une erreur est survenue. Veuillez réessayer dans quelques instants.");
      setBusy(null);
    }
  }

  async function handleTrial(planName: string) {
    setBusy(`trial:${planName}`);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/subscription/trial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planName }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Impossible d'activer l'essai gratuit.");
      } else {
        setNotice("Votre essai gratuit de 7 jours est activé.");
        await loadStatus();
      }
    } catch {
      setError("Une erreur est survenue. Veuillez réessayer dans quelques instants.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="min-h-screen bg-background px-6 py-10 text-white">
      <div className="mx-auto max-w-7xl">
        <div className="mb-10 text-center">
          <p className="mb-2 text-sm font-semibold uppercase tracking-wider text-brand-300">NL Agent</p>

          <h1 className="text-3xl font-bold md:text-4xl">Choisissez votre abonnement</h1>

          <p className="mx-auto mt-3 max-w-2xl text-white/60">
            Abonnement mensuel, payable par Mobile Money ou carte via SasPay. Votre abonnement
            s&apos;active automatiquement dès que le paiement est confirmé.
          </p>
        </div>

        {!loading && access?.allowed && (
          <div className="mx-auto mb-8 max-w-3xl rounded-2xl border border-brand-500/40 bg-brand-500/10 p-6 text-center">
            <h2 className="text-lg font-bold">
              {access.reason === "trial" ? "Essai gratuit en cours" : "Abonnement actif"}
              {access.planName ? ` · ${access.planName}` : ""}
            </h2>
            {access.expiresAt && (
              <p className="mt-1 text-sm text-white/70">
                {access.reason === "trial" ? "Fin de l'essai" : "Valable jusqu'au"}{" "}
                <strong>{formatDate(access.expiresAt)}</strong>
              </p>
            )}
          </div>
        )}

        {!loading && access && !access.allowed && (
          <div className="mx-auto mb-8 max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-center text-sm text-amber-100">
            {access.reason === "expired"
              ? "Votre essai ou votre abonnement est terminé. Choisissez une offre pour réactiver votre agent."
              : "Vous n'avez pas encore d'abonnement. Choisissez une offre pour activer votre agent."}
          </div>
        )}

        {notice && (
          <div className="mx-auto mb-6 max-w-2xl rounded-xl border border-brand-500/30 bg-brand-500/10 px-4 py-3 text-center text-sm text-brand-100">
            {notice}
          </div>
        )}

        {error && (
          <div className="mx-auto mb-6 max-w-2xl rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-center text-sm text-red-300">
            {error}
          </div>
        )}

        {returned && (
          <div className="mx-auto mb-8 max-w-2xl text-center">
            <button
              type="button"
              onClick={() => void syncPayment()}
              disabled={checking}
              className="rounded-xl border border-line px-5 py-2.5 text-sm font-medium text-white/80 transition hover:bg-white/5 disabled:opacity-60"
            >
              {checking ? "Vérification…" : "Vérifier mon paiement"}
            </button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          {PLAN_DETAILS.map((plan) => {
            const price = BILLING_PLANS.find((p) => p.name === plan.name)?.priceXof ?? 0;
            const isCurrent = access?.allowed && access.reason === "active" && access.planName === plan.name;

            return (
              <div
                key={plan.name}
                className={`relative flex flex-col rounded-2xl border p-6 ${
                  plan.recommended ? "border-brand-500 bg-brand-500/10" : "border-line bg-surface"
                }`}
              >
                {plan.recommended && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-500 px-4 py-1 text-xs font-semibold text-white">
                    Offre recommandée
                  </div>
                )}

                <div>
                  <h2 className="text-xl font-bold">{plan.name}</h2>
                  <p className="mt-2 min-h-[48px] text-sm text-white/60">{plan.description}</p>
                </div>

                <div className="mt-6">
                  <span className="text-4xl font-bold">{formatPrice(price)}</span>
                  <span className="ml-2 text-sm text-white/50">FCFA / mois</span>
                </div>

                <p className="mt-2 text-xs text-white/40">
                  Frais de paiement SasPay en sus : le total exact est affiché avant de payer.
                </p>

                <ul className="mt-6 flex-1 space-y-3">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-sm text-white/75">
                      <span className="mt-0.5 text-brand-300">✓</span>
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={() => void handlePay(plan.name)}
                  disabled={busy !== null}
                  className={`mt-8 block w-full rounded-xl px-4 py-3 text-center text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    plan.recommended
                      ? "bg-brand-500 text-white hover:bg-brand-400"
                      : "bg-white/10 text-white hover:bg-white/15"
                  }`}
                >
                  {busy === `pay:${plan.name}`
                    ? "Redirection vers le paiement…"
                    : isCurrent
                      ? "Renouveler pour 1 mois"
                      : "Payer avec SasPay"}
                </button>

                {!loading && !hasSubscription && (
                  <button
                    type="button"
                    onClick={() => void handleTrial(plan.name)}
                    disabled={busy !== null}
                    className="mt-3 block w-full rounded-xl border border-line px-4 py-2.5 text-center text-sm font-medium text-white/80 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy === `trial:${plan.name}` ? "Activation…" : "Essayer 7 jours gratuitement"}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-10 rounded-2xl border border-line bg-surface p-6 text-center">
          <h3 className="text-lg font-semibold">Besoin d&apos;aide ?</h3>

          <p className="mt-2 text-sm text-white/60">
            Un souci avec un paiement ? Écrivez-nous à support@nlacademyci.site en indiquant la
            référence reçue lors du paiement.
          </p>

          <Link
            href="/dashboard"
            className="mt-5 inline-block rounded-lg border border-line px-5 py-2 text-sm font-medium text-white/80 hover:bg-white/5"
          >
            Retour au dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
