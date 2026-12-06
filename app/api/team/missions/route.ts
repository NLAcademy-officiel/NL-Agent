import { NextResponse } from "next/server";

import { prisma } from "@/lib/database/prisma";
import { guardTeam } from "@/lib/team/guard";
import { missionTitle } from "@/lib/team/orchestrator";
import { ensureTeam, visibilityScope } from "@/lib/team/store";

export const runtime = "nodejs";

/** GET : historique des missions (limité à l'organisation / à l'utilisateur). */
export async function GET() {
  const guard = await guardTeam({ bucket: "list", limit: 60, requireSubscription: false });
  if ("response" in guard) return guard.response;

  const { session } = guard;

  const missions = await prisma.mission.findMany({
    where: visibilityScope(session),
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      title: true,
      status: true,
      provider: true,
      createdAt: true,
      completedAt: true,
      _count: { select: { tasks: true } },
    },
  });

  return NextResponse.json({ missions });
}

/** POST : crée une mission (sans l'exécuter). L'exécution se lance via /run. */
export async function POST(request: Request) {
  const guard = await guardTeam({ bucket: "create", limit: 6, requireSubscription: true });
  if ("response" in guard) return guard.response;

  const { session } = guard;

  const body = (await request.json().catch(() => null)) as { objective?: unknown } | null;
  const objective = typeof body?.objective === "string" ? body.objective.trim() : "";

  if (objective.length < 10) {
    return NextResponse.json({ error: "Décrivez la mission en au moins 10 caractères." }, { status: 400 });
  }

  if (objective.length > 6000) {
    return NextResponse.json({ error: "Mission trop longue (6 000 caractères maximum)." }, { status: 400 });
  }

  try {
    const team = await ensureTeam(session.organizationId);

    if (!team.some((a) => a.role === "DIRECTOR" && a.isActive)) {
      return NextResponse.json({ error: "Aucun Directeur IA actif : activez-le dans l'onglet Équipe." }, { status: 409 });
    }

    const mission = await prisma.mission.create({
      data: {
        organizationId: session.organizationId,
        userId: session.userId,
        title: missionTitle(objective),
        objective,
      },
      select: { id: true },
    });

    await prisma.missionEvent.create({
      data: { missionId: mission.id, type: "created", message: "Mission créée." },
    });

    return NextResponse.json({ id: mission.id }, { status: 201 });
  } catch (error) {
    console.error("Team mission create error:", error instanceof Error ? error.message : "inconnue");
    return NextResponse.json(
      { error: "Impossible de créer la mission (base de données indisponible ?)." },
      { status: 500 }
    );
  }
}
