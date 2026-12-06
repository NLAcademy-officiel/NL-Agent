import { NextResponse } from "next/server";

import { getEngine } from "@/lib/ai/engine";
import { prisma } from "@/lib/database/prisma";
import { guardTeam } from "@/lib/team/guard";
import { runMission } from "@/lib/team/orchestrator";
import {
  ensureTeam,
  loadMissionDetail,
  prismaMissionStore,
  toAgentLite,
  visibilityScope,
} from "@/lib/team/store";

export const runtime = "nodejs";
export const maxDuration = 300;

const STALE_MS = 6 * 60_000;

/**
 * Lance (ou reprend) l'exécution d'une mission.
 * Reprise : seules les tâches non terminées sont relancées.
 */
export async function POST(_request: Request, { params }: { params: { id: string } }) {
  const guard = await guardTeam({ bucket: "run", limit: 4, requireSubscription: true });
  if ("response" in guard) return guard.response;

  const { session } = guard;
  const scope = visibilityScope(session);

  const mission = await loadMissionDetail(params.id, scope);
  if (!mission) {
    return NextResponse.json({ error: "Mission introuvable." }, { status: 404 });
  }

  // Verrou : une seule exécution à la fois (reprise possible si une exécution est bloquée depuis > 6 min).
  const staleBefore = new Date(Date.now() - STALE_MS);
  const locked = await prisma.mission.updateMany({
    where: {
      id: mission.id,
      organizationId: session.organizationId,
      OR: [
        { status: { in: ["PENDING", "FAILED", "PARTIAL"] } },
        { status: { in: ["PLANNING", "RUNNING", "SYNTHESIZING"] }, updatedAt: { lt: staleBefore } },
      ],
    },
    data: { status: "PLANNING", error: null, startedAt: new Date(), completedAt: null },
  });

  if (locked.count === 0) {
    return NextResponse.json(
      { error: mission.status === "COMPLETED" ? "Cette mission est déjà terminée." : "Cette mission est déjà en cours d'exécution." },
      { status: 409 }
    );
  }

  const store = prismaMissionStore(mission.id);

  try {
    const team = (await ensureTeam(session.organizationId)).filter((a) => a.isActive);
    const director = team.find((a) => a.role === "DIRECTOR");
    const specialists = team.filter((a) => a.role === "SPECIALIST");

    if (!director || specialists.length === 0) {
      const error = !director
        ? "Aucun Directeur IA actif : activez-le dans l'onglet Équipe."
        : "Aucun spécialiste actif : activez au moins un agent dans l'onglet Équipe.";

      await prisma.mission.update({ where: { id: mission.id }, data: { status: "FAILED", error } });
      await store.addEvent("error", "mission_failed", error);
      return NextResponse.json({ error }, { status: 409 });
    }

    const engine = getEngine();

    const plan = mission.plan as unknown as { summary?: string } | null;
    const outcome = await runMission({
      objective: mission.objective,
      director: toAgentLite(director),
      specialists: specialists.map(toAgentLite),
      store,
      complete: engine.complete,
      existingPlanSummary: plan?.summary ?? null,
    });

    await prisma.mission.update({
      where: { id: mission.id },
      data: {
        status: outcome.status,
        finalResult: outcome.finalResult,
        provider: outcome.provider,
        model: outcome.model,
        error: outcome.error,
        completedAt: new Date(),
      },
    });

    await recordConversation(mission.id, session, mission.objective, outcome.finalResult).catch((error) =>
      console.error("Team mission conversation error:", error instanceof Error ? error.message : "inconnue")
    );
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : "Erreur inconnue";
    console.error("Team mission run error:", message);
    await prisma.mission
      .update({ where: { id: mission.id }, data: { status: "FAILED", error: "Erreur interne pendant l'exécution." } })
      .catch(() => undefined);
    await store.addEvent("error", "mission_failed", "Erreur interne pendant l'exécution.").catch(() => undefined);
  }

  const detail = await loadMissionDetail(mission.id, scope);
  return NextResponse.json({ mission: detail });
}

/** Associe la mission à une conversation (demande + livrable) pour la retrouver dans l'espace Conversations. */
async function recordConversation(
  missionId: string,
  session: { organizationId: string; userId: string },
  objective: string,
  result: string | null
) {
  if (!result) return;

  const existing = await prisma.mission.findUnique({ where: { id: missionId }, select: { conversationId: true } });
  if (existing?.conversationId) return;

  const visitorId = `team-${session.userId}`;
  const contact =
    (await prisma.contact.findFirst({ where: { organizationId: session.organizationId, visitorId } })) ??
    (await prisma.contact.create({
      data: { organizationId: session.organizationId, visitorId, name: "Équipe IA – missions" },
    }));

  const channel =
    (await prisma.channel.findFirst({
      where: { organizationId: session.organizationId, type: "WEBSITE" },
      orderBy: { createdAt: "asc" },
    })) ??
    (await prisma.channel.create({
      data: { organizationId: session.organizationId, type: "WEBSITE", name: "Équipe IA", isActive: true },
    }));

  const conversation = await prisma.conversation.create({
    data: { organizationId: session.organizationId, channelId: channel.id, contactId: contact.id, status: "CLOSED" },
  });

  await prisma.message.createMany({
    data: [
      { conversationId: conversation.id, direction: "INBOUND", senderType: "HUMAN", content: objective, metadata: { kind: "team_mission", missionId } },
      { conversationId: conversation.id, direction: "OUTBOUND", senderType: "AGENT", content: result, metadata: { kind: "team_mission_result", missionId } },
    ],
  });

  await prisma.mission.update({ where: { id: missionId }, data: { conversationId: conversation.id } });
}
