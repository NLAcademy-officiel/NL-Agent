import { NextResponse } from "next/server";
import OpenAI from "openai";
import { getInternalAdminSession } from "@/lib/internal/access";
import { prisma } from "@/lib/database/prisma";
import { INTERNAL_AGENTS, findInternalAgent, routeToSpecialist } from "@/lib/internal/team";

export const runtime = "nodejs";
const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 45_000, maxRetries: 1 })
  : null;

export async function GET() {
  const session = await getInternalAdminSession();
  if (!session) return NextResponse.json({ error: "Accès réservé à l'équipe de direction NLAcademy." }, { status: 403 });

  const [missions, totalMissions] = await Promise.all([
    prisma.internalMission.findMany({
      where: { createdByUserId: session.userId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true, requestedAgentId: true, assignedAgentId: true,
        assignedAgentName: true, department: true, task: true,
        answer: true, status: true, executionMode: true,
        errorMessage: true, requiresHumanApproval: true, createdAt: true
      }
    }),
    prisma.internalMission.count({ where: { createdByUserId: session.userId } })
  ]);

  return NextResponse.json({
    company: "NLAcademy",
    agents: INTERNAL_AGENTS.map(({ systemPrompt, keywords, ...agent }) => ({
      ...agent,
      status: "configured",
      operational: false
    })),
    aiConfigured: Boolean(openai),
    missions,
    totalMissions,
    note: "Les agents sont définis dans le registre. Leur capacité IA dépend de la disponibilité de l'API. Les actions externes nécessitent une intégration et une validation humaine."
  });
}

export async function POST(request: Request) {
  const session = await getInternalAdminSession();
  if (!session) return NextResponse.json({ error: "Accès réservé à l'équipe de direction NLAcademy." }, { status: 403 });

  const limitKey = `internal-team:${session.userId}`;
  const { rateLimit } = await import("@/lib/security/rate-limit");
  const limit = rateLimit(limitKey, 20, 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Trop de missions. Réessayez dans une minute." }, { status: 429 });

  let body: { agentId?: unknown; task?: unknown };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const task = typeof body.task === "string" ? body.task.trim() : "";
  if (!task || task.length > 6000) {
    return NextResponse.json({ error: "La mission est obligatoire et limitée à 6 000 caractères." }, { status: 400 });
  }

  const requestedId = typeof body.agentId === "string" ? body.agentId : "director";
  const selected = requestedId === "director" ? routeToSpecialist(task) : findInternalAgent(requestedId);
  if (!selected) return NextResponse.json({ error: "Agent inconnu." }, { status: 404 });

  const mission = await prisma.internalMission.create({
    data: {
      requestedAgentId: requestedId,
      assignedAgentId: selected.id,
      assignedAgentName: selected.name,
      department: selected.department,
      task,
      status: "PENDING",
      executionMode: "LIVE",
      createdByUserId: session.userId,
      requiresHumanApproval: true
    },
    select: { id: true }
  });

  if (!openai) {
    await prisma.internalMission.update({
      where: { id: mission.id },
      data: { status: "FAILED", errorMessage: "OPENAI_API_KEY non configurée." }
    });
    return NextResponse.json({ error: "La mission est enregistrée, mais OPENAI_API_KEY n'est pas configurée.", missionId: mission.id }, { status: 503 });
  }

  const directorContext = requestedId === "director"
    ? "Tu as été sollicité via le Directeur IA. Tu es le spécialiste désigné pour traiter la mission. Commence par préciser le pôle auquel tu appartiens et livre une réponse exploitable."
    : "";

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0.3,
      max_tokens: 1400,
      messages: [
        { role: "system", content: `${selected.systemPrompt}\n\nCONTEXTE ENTREPRISE : NLAcademy est l'entreprise mère. Ses activités comprennent NLAcademy Learn, NL-Agent, AfriPay, NL Garba Chic et les masterclasses.\n\nRÈGLES : N'invente pas les faits. Distingue clairement les informations connues, les hypothèses et les recommandations. N'affirme jamais qu'une action externe a été réalisée. Toute publication, dépense, transaction, modification de production ou action irréversible exige validation humaine. ${directorContext}` },
        { role: "user", content: task }
      ]
    });
    const answer = completion.choices[0]?.message?.content?.trim() || "Aucune réponse générée.";
    await prisma.internalMission.update({
      where: { id: mission.id },
      data: { answer, status: "COMPLETED", errorMessage: null }
    });
    return NextResponse.json({
      success: true,
      missionId: mission.id,
      requestedAgent: requestedId,
      assignedAgent: { id: selected.id, name: selected.name, department: selected.department },
      answer,
      requiresHumanApproval: true,
      usage: completion.usage ? { inputTokens: completion.usage.prompt_tokens, outputTokens: completion.usage.completion_tokens } : null
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    console.error("Internal team execution failed:", error);
    await prisma.internalMission.update({
      where: { id: mission.id },
      data: {
        status: "FAILED",
        errorMessage: message.slice(0, 2000)
      }
    });
    const isCreditsError = message.includes("no credits") || message.includes("insufficient_quota");
    return NextResponse.json({
      error: isCreditsError
        ? "La mission est enregistrée, mais le compte API OpenAI n'a plus de crédits. Rechargez-le pour relancer les missions."
        : "La mission est enregistrée, mais son exécution a échoué. Consultez l'historique et réessayez.",
      missionId: mission.id
    }, { status: 502 });
  }
}
