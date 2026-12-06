import { NextResponse } from "next/server";

import { AiEngineError, configuredProviders, getEngineFor } from "@/lib/ai/engine";
import { canManageTeam, guardTeam } from "@/lib/team/guard";

export const runtime = "nodejs";
export const maxDuration = 60;

async function ping(name: "nvidia" | "openai", configured: boolean) {
  if (!configured) return { configured: false, ok: false, detail: "Clé non configurée." };

  try {
    const result = await getEngineFor(name).complete({
      messages: [{ role: "user", content: "Réponds uniquement par le mot : OK" }],
      maxTokens: 20,
      temperature: 0,
      timeoutMs: 25_000,
    });

    return { configured: true, ok: true, detail: `Réponse reçue en ${result.durationMs} ms.` };
  } catch (error) {
    return {
      configured: true,
      ok: false,
      detail: error instanceof AiEngineError ? error.message : "Erreur inattendue.",
    };
  }
}

/**
 * Test réel des moteurs IA (administrateurs). Envoie une requête minimale à
 * chaque fournisseur configuré, séparément, sans jamais exposer de clé.
 */
export async function POST() {
  const guard = await guardTeam({ bucket: "health", limit: 3, requireSubscription: false });
  if ("response" in guard) return guard.response;

  if (!canManageTeam(guard.session.role)) {
    return NextResponse.json({ error: "Action réservée aux administrateurs." }, { status: 403 });
  }

  const config = configuredProviders();
  const [nvidia, openai] = await Promise.all([
    ping("nvidia", config.nvidia),
    ping("openai", config.openai),
  ]);

  return NextResponse.json({
    nvidia: { ...nvidia, model: config.nvidiaModel },
    openai: { ...openai, model: config.openaiModel },
    summary: nvidia.ok
      ? "NVIDIA Nemotron répond : l'équipe peut fonctionner sans OpenAI."
      : openai.ok
        ? "NVIDIA ne répond pas ; OpenAI prend le relais."
        : "Aucun moteur IA ne répond : les missions échoueront avec une erreur explicite.",
  });
}
