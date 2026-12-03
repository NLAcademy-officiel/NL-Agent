"use client";

import { useState } from "react";

import {
  IconCheck,
  IconCopy,
  IconShare,
  IconSpeaker,
  IconStop,
  IconThumbDown,
  IconThumbUp,
} from "@/components/chat/icons";
import { speechOutputSupported } from "@/lib/chat/speech";

type Props = {
  text: string;
  feedback?: "up" | "down";
  speaking: boolean;
  simplified?: boolean;
  onSpeak: () => void;
  onFeedback: (value: "up" | "down" | undefined) => void;
};

const buttonClass =
  "flex h-8 w-8 items-center justify-center rounded-lg text-white/45 transition hover:bg-white/5 hover:text-white";

export function MessageActions({ text, feedback, speaking, simplified, onSpeak, onFeedback }: Props) {
  const [notice, setNotice] = useState("");

  function flash(message: string) {
    setNotice(message);
    setTimeout(() => setNotice(""), 1600);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      flash("Copié");
    } catch {
      flash("Copie impossible");
    }
  }

  async function share() {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "NL Agent", text });
        return;
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
      }
    }

    // Repli : copie le texte, prêt à être collé.
    await copy();
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-0.5">
      <button type="button" onClick={copy} aria-label="Copier la réponse" title="Copier" className={buttonClass}>
        {notice === "Copié" ? <IconCheck className="h-[18px] w-[18px] text-brand-400" /> : <IconCopy className="h-[18px] w-[18px]" />}
      </button>

      <button type="button" onClick={share} aria-label="Partager la réponse" title="Partager" className={buttonClass}>
        <IconShare className="h-[18px] w-[18px]" />
      </button>

      {speechOutputSupported() && (
        <button
          type="button"
          onClick={onSpeak}
          aria-label={speaking ? "Arrêter la lecture" : "Lire la réponse à voix haute"}
          title={speaking ? "Arrêter la lecture" : "Lire à voix haute"}
          className={`${buttonClass} ${speaking ? "bg-brand-500/15 text-brand-300" : ""}`}
        >
          {speaking ? <IconStop className="h-[18px] w-[18px]" filled /> : <IconSpeaker className="h-[18px] w-[18px]" />}
        </button>
      )}

      <button
        type="button"
        onClick={() => onFeedback(feedback === "up" ? undefined : "up")}
        aria-label="Bonne réponse"
        aria-pressed={feedback === "up"}
        title="Bonne réponse"
        className={`${buttonClass} ${feedback === "up" ? "text-brand-300" : ""}`}
      >
        <IconThumbUp className="h-[18px] w-[18px]" filled={feedback === "up"} />
      </button>

      <button
        type="button"
        onClick={() => onFeedback(feedback === "down" ? undefined : "down")}
        aria-label="Mauvaise réponse"
        aria-pressed={feedback === "down"}
        title="Mauvaise réponse"
        className={`${buttonClass} ${feedback === "down" ? "text-red-300" : ""}`}
      >
        <IconThumbDown className="h-[18px] w-[18px]" filled={feedback === "down"} />
      </button>

      <span className="ml-2 text-xs text-white/35" aria-live="polite">
        {notice === "Copié" || notice === "Copie impossible"
          ? notice
          : feedback === "up"
            ? "Merci pour votre retour"
            : feedback === "down"
              ? "Merci, nous ferons mieux"
              : simplified
                ? "Mode simplifié"
                : ""}
      </span>
    </div>
  );
}
