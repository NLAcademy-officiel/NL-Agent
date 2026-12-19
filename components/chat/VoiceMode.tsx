"use client";

import { useEffect, useRef, useState } from "react";

import { IconClose, IconMic, IconStop } from "@/components/chat/icons";
import { Logo } from "@/components/chat/logo";
import { speechText } from "@/lib/chat/markdown";
import { getRecognition, speak, stopSpeaking, unlockSpeech, type RecognitionLike } from "@/lib/chat/speech";

type Phase = "listening" | "thinking" | "speaking" | "idle" | "denied" | "unsupported" | "blocked";

const LABELS: Record<Phase, string> = {
  listening: "Je vous écoute…",
  thinking: "Je réfléchis…",
  speaking: "Je réponds…",
  idle: "Touchez le micro pour parler",
  denied: "Autorisez le micro dans votre navigateur pour parler à NL Agent.",
  unsupported:
    "Votre navigateur ne permet pas la reconnaissance vocale. Essayez avec Chrome ou Safari.",
  blocked: "Le son est bloqué sur cet appareil. Touchez le bouton pour écouter la réponse.",
};

type Props = {
  onClose: () => void;
  /** Envoie le message dans la conversation et renvoie la réponse (vide en cas d'échec). */
  onSend: (text: string) => Promise<string>;
};

export function VoiceMode({ onClose, onSend }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");

  const aliveRef = useRef(true);
  const recRef = useRef<RecognitionLike | null>(null);
  const sendRef = useRef(onSend);
  const listenRef = useRef<() => void>(() => undefined);
  const replyRef = useRef("");

  sendRef.current = onSend;

  function listen() {
    const Recognition = getRecognition();

    if (!Recognition) {
      setPhase("unsupported");
      return;
    }

    stopSpeaking();

    const rec = new Recognition();
    rec.lang = "fr-FR";
    rec.continuous = false;
    rec.interimResults = true;

    let finalText = "";
    let lastText = "";
    let blocked = false;

    rec.onresult = (event) => {
      let finals = "";
      let interim = "";

      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (!result) continue;

        const piece = result[0]?.transcript ?? "";

        if (result.isFinal) finals += piece;
        else interim += piece;
      }

      finalText = finals;
      lastText = `${finals}${interim}`.trim();
      setTranscript(lastText);
    };

    rec.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        blocked = true;
        if (aliveRef.current) setPhase("denied");
      }
    };

    rec.onend = async () => {
      if (!aliveRef.current || recRef.current !== rec || blocked) return;

      const text = (finalText || lastText).trim();

      if (!text) {
        setPhase("idle");
        return;
      }

      setPhase("thinking");
      const answer = await sendRef.current(text);

      if (!aliveRef.current) return;

      if (!answer) {
        setPhase("idle");
        return;
      }

      replyRef.current = answer;
      setReply(answer);
      playReply(answer);
    };

    recRef.current = rec;
    setTranscript("");
    setPhase("listening");

    try {
      rec.start();
    } catch {
      setPhase("idle");
    }
  }

  /** Lit la réponse à voix haute ; si l'appareil bloque le son, un toucher du bouton la relance. */
  function playReply(answer: string) {
    setPhase("speaking");
    speak(
      answer,
      () => {
        if (aliveRef.current) listenRef.current();
      },
      () => {
        if (aliveRef.current) setPhase("blocked");
      }
    );
  }

  listenRef.current = listen;

  useEffect(() => {
    aliveRef.current = true;
    listenRef.current();

    return () => {
      aliveRef.current = false;
      stopSpeaking();

      try {
        recRef.current?.abort();
      } catch {
        /* ignoré */
      }
    };
  }, []);

  function onMicPress() {
    if (phase === "listening") {
      try {
        recRef.current?.stop();
      } catch {
        /* ignoré */
      }
    } else if (phase === "speaking") {
      stopSpeaking();
      listen();
    } else if (phase === "blocked") {
      // Ce toucher est un geste de l'utilisateur : le son est alors autorisé.
      unlockSpeech();
      playReply(replyRef.current);
    } else if (phase === "idle" || phase === "denied") {
      listen();
    }
  }

  const active = phase === "listening";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mode vocal"
      className="fixed inset-0 z-50 flex flex-col bg-ink/95 backdrop-blur"
    >
      <div className="flex h-16 items-center justify-end px-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="Quitter le mode vocal"
          className="rounded-xl p-2 text-white/60 transition hover:bg-white/5 hover:text-white"
        >
          <IconClose className="h-6 w-6" />
        </button>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="relative flex h-56 w-56 items-center justify-center">
          {active && (
            <>
              <span className="nl-ring absolute inset-6 rounded-full border border-brand-400/50" />
              <span
                className="nl-ring absolute inset-6 rounded-full border border-brand-400/30"
                style={{ animationDelay: "0.8s" }}
              />
            </>
          )}

          <Logo
            size={150}
            className={`h-36 w-36 ${phase === "speaking" ? "nl-breathe" : ""} ${
              phase === "thinking" ? "opacity-60" : ""
            }`}
          />
        </div>

        <p className="mt-4 max-w-sm text-[17px] text-white/80" aria-live="polite">
          {LABELS[phase]}
        </p>

        {transcript && (
          <p className="mt-4 max-w-md font-chat text-[19px] italic leading-7 text-white/55">
            « {transcript} »
          </p>
        )}

        {reply && phase !== "listening" && (
          <p className="mt-4 max-h-32 max-w-md overflow-y-auto font-chat text-[17px] leading-7 text-white/80">
            {speechText(reply)}
          </p>
        )}
      </div>

      <div className="flex items-center justify-center gap-6 pb-12 pt-4">
        <button
          type="button"
          onClick={onMicPress}
          disabled={phase === "thinking" || phase === "unsupported"}
          aria-label={active ? "Terminer et envoyer" : phase === "speaking" ? "Interrompre" : phase === "blocked" ? "Écouter la réponse" : "Parler"}
          className={`flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg transition disabled:opacity-40 ${
            active ? "bg-brand-500 hover:bg-brand-600" : "bg-white/10 hover:bg-white/15"
          }`}
        >
          {phase === "speaking" ? <IconStop className="h-8 w-8" filled /> : <IconMic className="h-8 w-8" />}
        </button>
      </div>
    </div>
  );
}
