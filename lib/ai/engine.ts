import OpenAI from "openai";

import {
  createEngine,
  type EngineMessage,
  type ProviderAdapter,
} from "@/lib/ai/engine-core";

export * from "@/lib/ai/engine-core";

/** Modèle NVIDIA documenté sur build.nvidia.com (surchargeable via NVIDIA_MODEL). */
export const DEFAULT_NVIDIA_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b";
export const DEFAULT_NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
export const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";

function toParams(messages: EngineMessage[]) {
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

function nvidiaAdapter(): ProviderAdapter | null {
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) return null;

  const model = process.env.NVIDIA_MODEL || DEFAULT_NVIDIA_MODEL;
  const client = new OpenAI({
    apiKey,
    baseURL: process.env.NVIDIA_BASE_URL || DEFAULT_NVIDIA_BASE_URL,
    maxRetries: 0,
  });

  return {
    name: "nvidia",
    model,
    async call({ messages, maxTokens, temperature, timeoutMs }) {
      // Raisonnement désactivé : la réponse arrive dans `content`, plus vite.
      const params = {
        model,
        messages: toParams(messages),
        max_tokens: maxTokens,
        temperature,
        chat_template_kwargs: { enable_thinking: false },
      } as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming;

      const result = await client.chat.completions.create(params, { timeout: timeoutMs });
      return result.choices[0]?.message?.content ?? "";
    },
  };
}

function openaiAdapter(): ProviderAdapter | null {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const model = process.env.OPENAI_MODEL || DEFAULT_OPENAI_MODEL;
  const client = new OpenAI({ apiKey, maxRetries: 0 });

  return {
    name: "openai",
    model,
    async call({ messages, maxTokens, temperature, timeoutMs }) {
      const result = await client.chat.completions.create(
        { model, messages: toParams(messages), max_tokens: maxTokens, temperature },
        { timeout: timeoutMs }
      );
      return result.choices[0]?.message?.content ?? "";
    },
  };
}

/** Construit le moteur à partir de l'environnement courant (lu à chaque appel). */
export function getEngine() {
  const adapters = [nvidiaAdapter(), openaiAdapter()].filter(
    (a): a is ProviderAdapter => a !== null
  );

  return createEngine(adapters);
}

/** Moteur limité à un seul fournisseur (test de santé : on veut savoir lequel répond vraiment). */
export function getEngineFor(name: "nvidia" | "openai") {
  const adapter = name === "nvidia" ? nvidiaAdapter() : openaiAdapter();
  return createEngine(adapter ? [adapter] : []);
}

export function configuredProviders() {
  return {
    nvidia: Boolean(process.env.NVIDIA_API_KEY),
    openai: Boolean(process.env.OPENAI_API_KEY),
    nvidiaModel: process.env.NVIDIA_MODEL || DEFAULT_NVIDIA_MODEL,
    openaiModel: process.env.OPENAI_MODEL || DEFAULT_OPENAI_MODEL,
  };
}
