/**
 * Cœur du moteur IA : bascule NVIDIA (principal) → OpenAI (secours).
 * Aucune dépendance : testable avec de faux fournisseurs.
 * Règle absolue : si aucun fournisseur ne répond, on lève une erreur explicite.
 * On ne fabrique JAMAIS une réponse IA.
 */

export type ProviderName = "nvidia" | "openai";

export type EngineMessage = { role: "system" | "user" | "assistant"; content: string };

export type EngineRequest = {
  messages: EngineMessage[];
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  /** Préférence de moteur : "auto" = NVIDIA d'abord, puis OpenAI. */
  prefer?: "auto" | ProviderName;
};

export type ProviderAdapter = {
  name: ProviderName;
  model: string;
  call(request: {
    messages: EngineMessage[];
    maxTokens: number;
    temperature: number;
    timeoutMs: number;
  }): Promise<string>;
};

export type EngineResult = {
  text: string;
  provider: ProviderName;
  model: string;
  durationMs: number;
  /** Fournisseurs essayés avant celui qui a répondu. */
  failures: ProviderFailure[];
};

export type AiErrorCode =
  | "NO_PROVIDER"
  | "AUTH"
  | "QUOTA"
  | "RATE_LIMIT"
  | "TIMEOUT"
  | "MODEL"
  | "EMPTY"
  | "UPSTREAM";

export type ProviderFailure = { provider: ProviderName; code: AiErrorCode; message: string };

const CODE_LABEL: Record<AiErrorCode, string> = {
  NO_PROVIDER: "non configuré",
  AUTH: "clé refusée",
  QUOTA: "crédit ou quota épuisé",
  RATE_LIMIT: "limite de requêtes atteinte",
  TIMEOUT: "délai dépassé",
  MODEL: "modèle introuvable",
  EMPTY: "réponse vide",
  UPSTREAM: "erreur du fournisseur",
};

const PROVIDER_LABEL: Record<ProviderName, string> = { nvidia: "NVIDIA", openai: "OpenAI" };

export class AiEngineError extends Error {
  code: AiErrorCode;
  failures: ProviderFailure[];

  constructor(code: AiErrorCode, message: string, failures: ProviderFailure[] = []) {
    super(message);
    this.name = "AiEngineError";
    this.code = code;
    this.failures = failures;
  }
}

/** Masque toute clé ou jeton qui se glisserait dans un message d'erreur. */
export function redactSecrets(text: string): string {
  return text
    .replace(/nvapi-[A-Za-z0-9_-]+/g, "[clé masquée]")
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "[clé masquée]")
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [masqué]");
}

export function classifyError(error: unknown): AiErrorCode {
  if (error instanceof AiEngineError) return error.code;

  const e = (error ?? {}) as { status?: unknown; name?: unknown; message?: unknown; code?: unknown };
  const status = typeof e.status === "number" ? e.status : 0;
  const name = typeof e.name === "string" ? e.name : "";
  const message = (typeof e.message === "string" ? e.message : "").toLowerCase();
  const code = typeof e.code === "string" ? e.code.toLowerCase() : "";

  if (
    name.includes("Timeout") ||
    name === "AbortError" ||
    message.includes("timed out") ||
    message.includes("timeout") ||
    code === "etimedout"
  ) {
    return "TIMEOUT";
  }

  if (
    status === 402 ||
    message.includes("insufficient_quota") ||
    message.includes("no credits") ||
    message.includes("credit") ||
    message.includes("quota") ||
    code.includes("quota") ||
    code.includes("credit")
  ) {
    return "QUOTA";
  }

  if (status === 401 || status === 403) return "AUTH";
  if (status === 429) return "RATE_LIMIT";
  if (status === 404) return "MODEL";

  return "UPSTREAM";
}

export function orderAdapters(adapters: ProviderAdapter[], prefer: EngineRequest["prefer"] = "auto") {
  const nvidia = adapters.filter((a) => a.name === "nvidia");
  const openai = adapters.filter((a) => a.name === "openai");

  return prefer === "openai" ? [...openai, ...nvidia] : [...nvidia, ...openai];
}

export function describeFailures(failures: ProviderFailure[]): string {
  return failures
    .map((f) => `${PROVIDER_LABEL[f.provider]} (${CODE_LABEL[f.code]})`)
    .join(" ; ");
}

export function createEngine(adapters: ProviderAdapter[], clock: () => number = Date.now) {
  async function complete(request: EngineRequest): Promise<EngineResult> {
    const ordered = orderAdapters(adapters, request.prefer);

    if (ordered.length === 0) {
      throw new AiEngineError(
        "NO_PROVIDER",
        "Aucun moteur IA n'est configuré (NVIDIA_API_KEY ou OPENAI_API_KEY manquante)."
      );
    }

    const failures: ProviderFailure[] = [];

    for (const adapter of ordered) {
      const startedAt = clock();

      try {
        const text = await adapter.call({
          messages: request.messages,
          maxTokens: request.maxTokens ?? 1500,
          temperature: request.temperature ?? 0.3,
          timeoutMs: request.timeoutMs ?? 60_000,
        });

        if (typeof text !== "string" || !text.trim()) {
          throw new AiEngineError("EMPTY", "Réponse vide.");
        }

        return {
          text: text.trim(),
          provider: adapter.name,
          model: adapter.model,
          durationMs: clock() - startedAt,
          failures,
        };
      } catch (error) {
        const code = classifyError(error);
        const raw = error instanceof Error ? error.message : String(error);

        failures.push({ provider: adapter.name, code, message: redactSecrets(raw).slice(0, 300) });
      }
    }

    const last = failures[failures.length - 1];

    throw new AiEngineError(
      last?.code ?? "UPSTREAM",
      `Aucun moteur IA n'a pu répondre : ${describeFailures(failures)}.`,
      failures
    );
  }

  return { complete, providers: adapters.map((a) => ({ name: a.name, model: a.model })) };
}
