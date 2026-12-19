"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export type QuotaNotice = { resetAt: number; tier: string };

function clock(resetAt: number) {
  const date = new Date(resetAt);
  const time = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? time
    : `${date.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} à ${time}`;
}

function remaining(resetAt: number) {
  const minutes = Math.max(0, Math.ceil((resetAt - Date.now()) / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0) return `${h} h ${m.toString().padStart(2, "0")} min`;
  return `${m} min`;
}

/** Phrase lue à voix haute en mode vocal. */
export function quotaSpeech(resetAt: number) {
  return `Vous avez atteint votre quota d'utilisation. Il se réinitialise à ${clock(resetAt).replace(":", " heures ")}. Vous pouvez mettre à niveau votre offre pour continuer tout de suite.`;
}

export function QuotaCard({
  notice,
  onExpire,
  onDismiss,
}: {
  notice: QuotaNotice;
  onExpire: () => void;
  onDismiss: () => void;
}) {
  const [, tick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      if (Date.now() >= notice.resetAt) onExpire();
      else tick((n) => n + 1);
    }, 15_000);
    return () => clearInterval(id);
  }, [notice.resetAt, onExpire]);

  return (
    <div
      role="alert"
      className="nl-shake rounded-2xl border border-red-500/40 bg-red-500/10 p-4 font-sans text-[15px] leading-6"
    >
      <p className="font-bold text-red-300">❌ Quota d&apos;utilisation atteint</p>
      <p className="mt-1 text-white/80">
        Votre quota {notice.tier === "visitor" ? "gratuit" : `de l'offre ${notice.tier}`} est épuisé. Il se
        réinitialise à <strong className="text-white">{clock(notice.resetAt)}</strong> (dans {remaining(notice.resetAt)}).
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href="/dashboard/abonnement"
          className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-400"
        >
          Mettre à niveau
        </Link>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-xl border border-white/15 px-4 py-2 text-sm text-white/70 transition hover:bg-white/5"
        >
          Attendre la réinitialisation
        </button>
      </div>
    </div>
  );
}
