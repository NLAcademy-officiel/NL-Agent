/** Lecture à voix haute (synthèse vocale du navigateur) et reconnaissance vocale. */

let token = 0;

export function speechOutputSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** À appeler dans un geste de l'utilisateur (clic) : certains navigateurs mobiles l'exigent. */
export function unlockSpeech() {
  try {
    if (speechOutputSupported()) window.speechSynthesis.speak(new SpeechSynthesisUtterance(""));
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

function cleanForSpeech(text: string) {
  return text
    .replace(/\*\*/g, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/https?:\/\/\S+/g, "lien")
    .replace(/[#`_]/g, "")
    .replace(/\s+/g, " ")
    .trim();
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
    if ((current + sentence).length > 200 && current) {
      result.push(current.trim());
      current = sentence;
    } else {
      current += sentence;
    }
  }

  if (current.trim()) result.push(current.trim());

  return result;
}

/** Lit le texte à voix haute. `onEnd` est appelé à la fin, sauf si la lecture est interrompue. */
export function speak(text: string, onEnd?: () => void) {
  if (!speechOutputSupported()) {
    onEnd?.();
    return;
  }

  stopSpeaking();

  const mine = token;
  const clean = cleanForSpeech(text);
  const parts = chunks(clean);

  if (parts.length === 0) {
    onEnd?.();
    return;
  }

  const lang = detectLang(clean);
  const voice = window.speechSynthesis
    .getVoices()
    .find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2)));

  let index = 0;

  const next = () => {
    if (mine !== token) return;

    const part = parts[index];
    index += 1;

    if (part === undefined) {
      onEnd?.();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(part);
    utterance.lang = lang;
    if (voice) utterance.voice = voice;
    utterance.onend = next;
    utterance.onerror = () => {
      if (mine === token) onEnd?.();
    };

    window.speechSynthesis.speak(utterance);
  };

  next();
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
