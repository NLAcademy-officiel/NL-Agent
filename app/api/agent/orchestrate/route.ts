import { NextResponse } from "next/server";
import OpenAI from "openai";
import { prisma } from "@/lib/database/prisma";
import { getAuthenticatedSession } from "@/lib/auth/guard";
import { rateLimit } from "@/lib/security/rate-limit";
import {
  SUBSCRIPTION_REQUIRED_MESSAGE,
  getOrganizationAccess,
  isBillingBypassUser,
} from "@/lib/billing/organization-access";

export const runtime = "nodejs";
export const maxDuration = 120;

const nvidia = process.env.NVIDIA_API_KEY
  ? new OpenAI({
      apiKey: process.env.NVIDIA_API_KEY,
      baseURL: process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1",
      timeout: 90_000,
      maxRetries: 1,
    })
  : null;
const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 90_000, maxRetries: 1 })
  : null;
const model = nvidia
  ? process.env.NVIDIA_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b"
  : process.env.OPENAI_MODEL || "gpt-4o-mini";

async function complete(messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[]) {
  const primary = nvidia ?? openai;
  if (!primary) throw new Error("Aucun fournisseur IA configuré (NVIDIA_API_KEY ou OPENAI_API_KEY).");
  try {
    const result = await primary.chat.completions.create({
      model: nvidia ? model : (process.env.OPENAI_MODEL || "gpt-4o-mini"),
      messages,
      temperature: 0.3,
      max_tokens: 1200,
    });
    return result.choices[0]?.message?.content?.trim() || "";
  } catch (error) {
    if (nvidia && openai) {
      console.error("Nemotron orchestration failed; falling back to OpenAI:", error);
      const result = await openai.chat.completions.create({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        messages,
        temperature: 0.3,
        max_tokens: 1200,
      });
      return result.choices[0]?.message?.content?.trim() || "";
    }
    throw error;
  }
}

function safeText(value: unknown, max = 8000) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(request: Request) {
  try {
    const session = await getAuthenticatedSession();
    if (!session) return NextResponse.json({ error: "Non authentifié." }, { status: 401 });

    const limit = rateLimit(`orchestrate:${session.userId}`, 5, 60_000);
    if (!limit.ok) {
      return NextResponse.json(
        { error: "Trop de missions lancées. Réessayez dans une minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
      );
    }

    if (!(await isBillingBypassUser(session))) {
      const access = await getOrganizationAccess(session.organizationId);
      if (!access.allowed) {
        return NextResponse.json(
          { error: SUBSCRIPTION_REQUIRED_MESSAGE, code: "SUBSCRIPTION_REQUIRED", reason: access.reason },
          { status: 402 },
        );
      }
    }

    let body: Record<string, unknown>;
    try { body = await request.json(); }
    catch { return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 }); }

    const task = safeText(body.task, 8000);
    if (!task) return NextResponse.json({ error: "Le champ task est obligatoire." }, { status: 400 });

    const agents = await prisma.agent.findMany({
      where: { organizationId: session.organizationId, status: "ACTIVE" },
      include: { knowledge: true },
      orderBy: { createdAt: "asc" },
      take: 12,
    });
    if (agents.length === 0) {
      return NextResponse.json({ error: "Aucun agent actif dans cette organisation." }, { status: 409 });
    }

    const visitorId = `dashboard-${session.userId}`;
    const contact = await prisma.contact.upsert({
      where: { id: "__not_used__" },
      update: {},
      create: { organizationId: session.organizationId, visitorId, name: "Directeur IA" },
    }).catch(async () => {
      const existing = await prisma.contact.findFirst({
        where: { organizationId: session.organizationId, visitorId },
      });
      if (existing) return existing;
      return prisma.contact.create({
        data: { organizationId: session.organizationId, visitorId, name: "Directeur IA" },
      });
    });

    let channel = await prisma.channel.findFirst({
      where: { organizationId: session.organizationId, type: "WEBSITE" },
      orderBy: { createdAt: "asc" },
    });
    if (!channel) {
      channel = await prisma.channel.create({
        data: { organizationId: session.organizationId, type: "WEBSITE", name: "NL-Agent Missions", isActive: true },
      });
    }

    const conversation = await prisma.conversation.create({
      data: {
        organizationId: session.organizationId,
        agentId: agents[0].id,
        channelId: channel.id,
        contactId: contact.id,
        status: "OPEN",
      },
    });

    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        direction: "INBOUND",
        senderType: "HUMAN",
        type: "TEXT",
        content: task,
        metadata: { kind: "mission", status: "running" },
      },
    });

    const roster = agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      description: agent.description || "",
      role: agent.systemPrompt || "",
    }));

    let plan: string;
    try {
      plan = await complete([
        {
          role: "system",
          content: "Tu es le Directeur IA de NL-Agent. Décompose la demande en étapes utiles. Choisis uniquement parmi les agents fournis. Réponds en français avec un plan bref et une liste d'agents à mobiliser en citant leurs noms exacts. N'invente pas de capacités.",
        },
        { role: "user", content: JSON.stringify({ mission: task, agents: roster }) },
      ]);
    } catch (error) {
      console.error("Mission planning failed:", error);
      await prisma.message.create({
        data: {
          conversationId: conversation.id,
          direction: "OUTBOUND",
          senderType: "SYSTEM",
          type: "TEXT",
          content: "Mission non exécutée : aucun moteur IA n'a répondu. Vérifiez NVIDIA_API_KEY et OPENAI_API_KEY.",
          metadata: { kind: "mission", status: "failed" },
        },
      });
      return NextResponse.json({ error: "Impossible de contacter le moteur IA.", conversationId: conversation.id }, { status: 502 });
    }

    const ranked = agents.map((agent) => {
      const haystack = (agent.name + " " + (agent.description || "") + " " + (agent.systemPrompt || "")).toLocaleLowerCase();
      const terms = task.toLocaleLowerCase().split(/[^\\p{L}\\p{N}]+/u).filter((w) => w.length > 3);
      const score = terms.reduce((sum, term) => sum + (haystack.includes(term) ? 1 : 0), 0);
      return { agent, score };
    }).sort((a, b) => b.score - a.score);

    const selected = ranked.filter((item) => item.score > 0).slice(0, 3).map((item) => item.agent);
    const specialists = (selected.length ? selected : agents.slice(0, Math.min(2, agents.length)));

    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        direction: "OUTBOUND",
        senderType: "SYSTEM",
        type: "TEXT",
        content: "PLAN DU DIRECTEUR IA\n" + plan + "\n\nAgents mobilisés : " + specialists.map((a) => a.name).join(", "),
        metadata: { kind: "mission_plan", agentIds: specialists.map((a) => a.id) },
      },
    });

    const results = await Promise.all(specialists.map(async (agent) => {
      const knowledge = agent.knowledge.map((item) => `${item.title}: ${item.content}`).join("\\n").slice(0, 12000);
      try {
        const output = await complete([
          {
            role: "system",
            content: `Tu es ${agent.name}, spécialiste de NL-Agent. Rôle et consignes: ${agent.systemPrompt || agent.description || "Analyse et exécute la partie de mission pertinente."}\\nConnaissances disponibles:\\n${knowledge || "Aucune connaissance supplémentaire."}\\nRéponds en français, concrètement. N'affirme pas avoir effectué une action externe. Signale les informations manquantes.`,
          },
          { role: "user", content: `Mission globale: ${task}\\nPlan du Directeur: ${plan}\\nTa tâche: traite la partie relevant de ton expertise et livre un résultat exploitable.` },
        ]);
        return { agent, output, ok: true as const };
      } catch (error) {
        console.error(`Agent ${agent.name} failed:`, error);
        return { agent, output: "Cet agent n'a pas pu répondre (erreur fournisseur IA).", ok: false as const };
      }
    }));

    for (const result of results) {
      await prisma.message.create({
        data: {
          conversationId: conversation.id,
          direction: "OUTBOUND",
          senderType: "AGENT",
          type: "TEXT",
          content: `[ ${result.agent.name} ]\\n${result.output}`,
          metadata: { kind: "agent_run", agentId: result.agent.id, success: result.ok },
        },
      });
    }

    let finalAnswer = "";
    try {
      finalAnswer = await complete([
        {
          role: "system",
          content: "Tu es le Directeur IA. Synthétise les contributions des agents en une réponse finale claire, cohérente et actionnable en français. Distingue ce qui a été réellement produit de ce qui reste à faire. N'invente aucune exécution externe.",
        },
        {
          role: "user",
          content: JSON.stringify({
            mission: task,
            plan,
            contributions: results.map((r) => ({ agent: r.agent.name, success: r.ok, result: r.output })),
          }),
        },
      ]);
    } catch (error) {
      console.error("Mission synthesis failed:", error);
      finalAnswer = results.map((r) => `### ${r.agent.name}\\n${r.output}`).join("\\n\\n");
    }

    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        direction: "OUTBOUND",
        senderType: "AGENT",
        type: "TEXT",
        content: "SYNTHÈSE DU DIRECTEUR IA\\n" + finalAnswer,
        metadata: {
          kind: "mission_result",
          status: results.every((r) => r.ok) ? "completed" : "partial",
          provider: nvidia ? "nvidia" : "openai",
          agentIds: specialists.map((a) => a.id),
        },
      },
    });

    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    });

    return NextResponse.json({
      success: true,
      status: results.every((r) => r.ok) ? "completed" : "partial",
      conversationId: conversation.id,
      provider: nvidia ? "nvidia" : "openai",
      plan,
      agents: results.map((r) => ({ id: r.agent.id, name: r.agent.name, success: r.ok, result: r.output })),
      result: finalAnswer,
    });
  } catch (error) {
    console.error("NL-Agent orchestration error:", error);
    return NextResponse.json({ error: "Erreur pendant l'orchestration de la mission." }, { status: 500 });
  }
}
