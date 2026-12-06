import { NextResponse } from "next/server";
import OpenAI from "openai";
import { getInternalAdminSession } from "@/lib/internal/access";
import { INTERNAL_AGENTS, findInternalAgent, routeToSpecialist } from "@/lib/internal/team";

export const runtime = "nodejs";
const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 45_000, maxRetries: 1 })
  : null;

export async function GET() {
  const session = await getInternalAdminSession();
  if (!session) return NextResponse.json({ error: "Accès réservé à l'équipe de direction NLAcademy." }, { status: 403 });
  return NextResponse.json({
    company: "NLAcademy",
    agents: INTERNAL_AGENTS.map(({ systemPrompt, keywords, ...agent }) => ({ ...agent, status: "ready" })),
    aiConfigured: Boolean(openai),
    note: "Les agents peuvent analyser et préparer des livrables. Les actions externes nécessitent une intégration et une validation."
  });
}

export async function POST(request: Request) {
  const session = await getInternalAdminSession();
  if (!session) return NextResponse.json({ error: "Accès réservé à l'équipe de direction NLAcademy." }, { status: 403 });
  if (!openai) return NextResponse.json({ error: "OPENAI_API_KEY n'est pas configurée dans l'environnement serveur." }, { status: 503 });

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
    return NextResponse.json({
      success: true,
      requestedAgent: requestedId,
      assignedAgent: { id: selected.id, name: selected.name, department: selected.department },
      answer,
      requiresHumanApproval: true,
      usage: completion.usage ? { inputTokens: completion.usage.prompt_tokens, outputTokens: completion.usage.completion_tokens } : null
    });
  } catch (error) {
    console.error("Internal team execution failed:", error);
    return NextResponse.json({ error: "La mission n'a pas pu être exécutée. Vérifiez la configuration IA et réessayez." }, { status: 502 });
  }
}
