import { NextResponse } from "next/server";
import OpenAI from "openai";

import { prisma } from "@/lib/database/prisma";
import { getAuthenticatedSession } from "@/lib/auth/guard";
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
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 60_000, maxRetries: 1 })
  : null;

const model = nvidia
  ? process.env.NVIDIA_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b"
  : process.env.OPENAI_MODEL || "gpt-4o-mini";

async function generate(system: string, user: string) {
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];

  if (nvidia) {
    try {
      const result = await nvidia.chat.completions.create({
        model, messages, temperature: 0.3, max_tokens: 1200,
      });
      const text = result.choices[0]?.message?.content;
      if (typeof text === "string" && text.trim()) return { text: text.trim(), provider: "nvidia", model };
      throw new Error("Réponse Nemotron vide");
    } catch (error) {
      console.error("Orchestrator Nemotron error:", error);
    }
  }

  if (openai) {
    const result = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      messages, temperature: 0.3, max_tokens: 1200,
    });
    const text = result.choices[0]?.message?.content;
    if (typeof text === "string" && text.trim()) {
      return { text: text.trim(), provider: "openai", model: process.env.OPENAI_MODEL || "gpt-4o-mini" };
    }
  }

  throw new Error("Aucun fournisseur IA disponible ou réponse vide.");
}

export async function POST(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session) return NextResponse.json({ error: "Non authentifié." }, { status: 401 });

  try {
    if (!(await isBillingBypassUser(session))) {
      const access = await getOrganizationAccess(session.organizationId);
      if (!access.allowed) {
        return NextResponse.json(
          { error: SUBSCRIPTION_REQUIRED_MESSAGE, code: "SUBSCRIPTION_REQUIRED", reason: access.reason },
          { status: 402 }
        );
      }
    }

    const body = await request.json().catch(() => null) as { mission?: unknown; conversationId?: unknown } | null;
    const mission = typeof body?.mission === "string" ? body.mission.trim() : "";
    if (!mission) return NextResponse.json({ error: "Le champ mission est obligatoire." }, { status: 400 });
    if (mission.length > 6000) return NextResponse.json({ error: "Mission trop longue (maximum 6 000 caractères)." }, { status: 400 });

    const agents = await prisma.agent.findMany({
      where: { organizationId: session.organizationId, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
      take: 5,
      include: { knowledge: { orderBy: { updatedAt: "desc" }, take: 5 } },
    });
    if (agents.length === 0) return NextResponse.json({ error: "Aucun agent actif dans cette organisation." }, { status: 404 });

    const director = agents[0];
    if (!director) {
      return NextResponse.json({ error: "Aucun Directeur IA actif n'est configuré." }, { status: 409 });
    }
    const specialists = agents.slice(1);
    const visitorId = `orchestrator-${session.userId}`;

    const contact = await prisma.contact.upsert({
      where: { id: "__never_match__" },
      update: {},
      create: { organizationId: session.organizationId, visitorId, name: "Directeur IA – missions" },
    }).catch(async () => {
      const existing = await prisma.contact.findFirst({ where: { organizationId: session.organizationId, visitorId } });
      if (existing) return existing;
      return prisma.contact.create({ data: { organizationId: session.organizationId, visitorId, name: "Directeur IA – missions" } });
    });

    let channel = await prisma.channel.findFirst({
      where: { organizationId: session.organizationId, type: "WEBSITE" },
      orderBy: { createdAt: "asc" },
    });
    if (!channel) {
      channel = await prisma.channel.create({
        data: { organizationId: session.organizationId, type: "WEBSITE", name: "Équipe IA – orchestrateur", isActive: true },
      });
    }

    const conversation = await prisma.conversation.create({
      data: {
        organizationId: session.organizationId,
        agentId: director.id,
        channelId: channel.id,
        contactId: contact.id,
        status: "OPEN",
      },
    });

    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        direction: "INBOUND",
        senderType: "CONTACT",
        content: mission,
        metadata: { kind: "orchestrated_mission", status: "RUNNING" },
      },
    });

    const stages: Array<{ agentId: string; agentName: string; role: string; output: string; provider: string; model: string }> = [];
    let planning = await generate(
      "Tu es le Directeur IA de NLAcademy. Décompose la mission en étapes concrètes, identifie les compétences requises et définis les critères de réussite. Ne prétends pas avoir exécuté une action externe.",
      mission
    );
    stages.push({ agentId: director.id, agentName: director.name, role: "DIRECTEUR – PLANIFICATION", output: planning.text, provider: planning.provider, model: planning.model });
    await prisma.message.create({
      data: {
        conversationId: conversation.id, direction: "OUTBOUND", senderType: "SYSTEM",
        content: planning.text, metadata: { kind: "mission_stage", stage: "planning", agentId: director.id, provider: planning.provider, model: planning.model },
      },
    });

    let context = `Mission : ${mission}\n\nPlan du Directeur :\n${planning.text}`;
    for (const specialist of specialists) {
      const knowledge = specialist.knowledge.map(item => `${item.title}: ${item.content}`).join("\n").slice(0, 5000);
      const result = await generate(
        `Tu es ${specialist.name}, agent spécialisé de NL-Agent. Description: ${specialist.description || "Spécialiste polyvalent"}. Instructions: ${specialist.systemPrompt || "Fournis une contribution précise, utile et vérifiable."}. Base de connaissances: ${knowledge || "Aucune base de connaissances dédiée."}. Réponds uniquement sur ta contribution à la mission. Distingue les faits, hypothèses et actions qui nécessitent une intervention humaine.`,
        context
      );
      stages.push({ agentId: specialist.id, agentName: specialist.name, role: "SPÉCIALISTE", output: result.text, provider: result.provider, model: result.model });
      await prisma.message.create({
        data: {
          conversationId: conversation.id, direction: "OUTBOUND", senderType: "AGENT",
          content: result.text, metadata: { kind: "mission_stage", stage: "specialist", agentId: specialist.id, agentName: specialist.name, provider: result.provider, model: result.model },
        },
      });
      context += `\n\nContribution de ${specialist.name}:\n${result.text}`;
    }

    const final = await generate(
      "Tu es le Directeur IA de NLAcademy. À partir de la mission, du plan et des contributions reçues, produis une réponse finale structurée : résultat, décisions, tâches restantes, risques et validations humaines nécessaires. N'affirme jamais qu'une action externe a été réalisée si elle ne l'a pas été.",
      context
    );
    await prisma.message.create({
      data: {
        conversationId: conversation.id, direction: "OUTBOUND", senderType: "AGENT",
        content: final.text, metadata: { kind: "mission_final", status: "COMPLETED", provider: final.provider, model: final.model, stages: stages.length },
      },
    });
    await prisma.conversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() } });

    return NextResponse.json({
      success: true,
      status: "COMPLETED",
      conversationId: conversation.id,
      provider: final.provider,
      model: final.model,
      director: director.name,
      specialists: specialists.map(agent => agent.name),
      stages,
      result: final.text,
      note: specialists.length ? "Mission traitée séquentiellement par le Directeur et les agents actifs disponibles." : "Aucun spécialiste distinct n'est configuré : le Directeur a traité la mission seul.",
    });
  } catch (error) {
    console.error("Multi-agent orchestration error:", error);
    return NextResponse.json({ error: "La mission n'a pas pu être terminée. Consultez les journaux serveur.", detail: error instanceof Error ? error.message : "Erreur inconnue" }, { status: 500 });
  }
}
