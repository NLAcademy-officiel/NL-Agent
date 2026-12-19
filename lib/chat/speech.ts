import { speechText } from "@/lib/chat/markdown";

/** Lecture à voix haute (synthèse vocale du navigateur) et reconnaissance vocale. */

let token = 0;

export function speechOutputSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** À appeler dans un geste de l'utilisateur (clic) : iOS et Android l'exigent pour débloquer le son. */
export function unlockSpeech() {
  try {
    if (!speechOutputSupported()) return;

    const synth = window.speechSynthesis;
    synth.resume();

    const utterance = new SpeechSynthesisUtterance(" ");
    utterance.volume = 0;
    synth.speak(utterance);
  } catch {
    /* ignoré */
  }
}

export function stopSpeaking() {
  token += 1;

  try {
    if (speechOutputSupported()) window.speechSynthesis.cancel();
  } catch {
    /* ignoré */
  }
}

function detectLang(text: string) {
  const english = (text.match(/\b(the|and|you|your|is|are|with|for|can|what)\b/gi) ?? []).length;
  const french = (text.match(/\b(le|la|les|et|vous|votre|est|sont|avec|pour|des|une|un)\b/gi) ?? [])
    .length;

  return english > french + 1 ? "en-US" : "fr-FR";
}

function chunks(text: string) {
  const sentences = text.match(/[^.!?…]+[.!?…]*\s*/g) ?? [text];
  const result: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if ((current + sentence).length > 180 && current) {
      result.push(current.trim());
      current = sentence;
    } else {
      current += sentence;
    }
  }

  if (current.trim()) result.push(current.trim());

  return result;
}

/** Les voix se chargent de façon asynchrone sur Chrome et Android : on les attend brièvement. */
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    const now = synth.getVoices();

    if (now.length > 0) return resolve(now);

    const done = () => {
      synth.removeEventListener("voiceschanged", done);
      resolve(synth.getVoices());
    };

    synth.addEventListener("voiceschanged", done);
    setTimeout(done, 800);
  });
}

/**
 * Lit le texte à voix haute.
 * - `onEnd` : appelé à la fin de la lecture (pas si elle est interrompue) ;
 * - `onBlocked` : appelé si l'appareil refuse de produire du son (il faut alors un nouveau toucher).
 */
export function speak(text: string, onEnd?: () => void, onBlocked?: () => void) {
  if (!speechOutputSupported()) {
    onBlocked ? onBlocked() : onEnd?.();
    return;
  }

  stopSpeaking();

  const mine = token;
  const parts = chunks(speechText(text));

  if (parts.length === 0) {
    onEnd?.();
    return;
  }

  const lang = detectLang(parts.join(" "));

  // Chrome ignore un speak() lancé juste après cancel() : courte pause.
  setTimeout(async () => {
    if (mine !== token) return;

    const voices = await loadVoices();
    if (mine !== token) return;

    const prefix = lang.slice(0, 2);
    const voice =
      voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(prefix));

    const synth = window.speechSynthesis;
    let index = 0;
    let started = false;

    const watchdog = setTimeout(() => {
      if (mine === token && !started && !synth.speaking) {
        stopSpeaking();
        onBlocked ? onBlocked() : onEnd?.();
      }
    }, 3000);

    const next = () => {
      if (mine !== token) return;

      const part = parts[index];
      index += 1;

      if (part === undefined) {
        clearTimeout(watchdog);
        onEnd?.();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(part);
      utterance.lang = voice?.lang ?? lang;
      if (voice) utterance.voice = voice;
      utterance.volume = 1;
      utterance.rate = 1;
      utterance.onstart = () => {
        started = true;
      };
      utterance.onend = next;
      utterance.onerror = (event) => {
        if (mine !== token) return;

        const reason = (event as SpeechSynthesisErrorEvent).error;

        // « interrupted » / « canceled » : arrêt volontaire. « not-allowed » : geste requis.
        if (reason === "interrupted" || reason === "canceled") return;

        clearTimeout(watchdog);
        if (reason === "not-allowed") onBlocked ? onBlocked() : onEnd?.();
        else onEnd?.();
      };

      synth.resume();
      synth.speak(utterance);
    };

    next();
  }, 120);
}

/* Reconnaissance vocale (non incluse dans les types DOM standard). */

export interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((event: {
        results: { length: number; [index: number]: { isFinal: boolean; 0: { transcript: string } } };
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export function getRecognition(): (new () => RecognitionLike) | null {
  if (typeof window === "undefined") return null;

  const w = window as unknown as {
    SpeechRecognition?: new () => RecognitionLike;
    webkitSpeechRecognition?: new () => RecognitionLike;
  };

  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Petite vibration (Android). Sans effet sur les appareils qui ne la prennent pas en charge. */
export function vibrate(pattern: number | number[]) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    /* ignoré */
  }
}
