import { NextResponse } from "next/server";

import { prisma } from "@/lib/database/prisma";
import { canManageTeam, guardTeam } from "@/lib/team/guard";
import { ensureTeam } from "@/lib/team/store";

export const runtime = "nodejs";

const ENGINES = ["auto", "nvidia", "openai"];

function slug(name: string) {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** Liste des agents de l'équipe, avec leur historique de missions. */
export async function GET() {
  const guard = await guardTeam({ bucket: "agents", limit: 60, requireSubscription: false });
  if ("response" in guard) return guard.response;

  const { session } = guard;

  try {
    const agents = await ensureTeam(session.organizationId);

    const history = await prisma.missionTask.groupBy({
      by: ["agentId", "status"],
      where: { mission: { organizationId: session.organizationId } },
      _count: { _all: true },
    });

    return NextResponse.json({
      canManage: canManageTeam(session.role),
      agents: agents.map((agent) => {
        const rows = history.filter((h) => h.agentId === agent.id);
        return {
          id: agent.id,
          key: agent.key,
          name: agent.name,
          specialty: agent.specialty,
          instructions: agent.instructions,
          role: agent.role,
          engine: agent.engine,
          isActive: agent.isActive,
          isSystem: agent.isSystem,
          missions: {
            completed: rows.find((r) => r.status === "COMPLETED")?._count._all ?? 0,
            failed: rows.find((r) => r.status === "FAILED")?._count._all ?? 0,
          },
        };
      }),
    });
  } catch (error) {
    console.error("Team agents list error:", error instanceof Error ? error.message : "inconnue");
    return NextResponse.json({ error: "Impossible de charger l'équipe." }, { status: 500 });
  }
}

/** Création d'un spécialiste personnalisé (propriétaire/administrateur). */
export async function POST(request: Request) {
  const guard = await guardTeam({ bucket: "agents-write", limit: 20, requireSubscription: false });
  if ("response" in guard) return guard.response;

  const { session } = guard;
  if (!canManageTeam(session.role)) {
    return NextResponse.json({ error: "Action réservée aux administrateurs." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 60) : "";
  const specialty = typeof body?.specialty === "string" ? body.specialty.trim().slice(0, 200) : "";
  const instructions = typeof body?.instructions === "string" ? body.instructions.trim().slice(0, 4000) : "";
  const engine = typeof body?.engine === "string" && ENGINES.includes(body.engine) ? body.engine : "auto";

  if (!name || !specialty || !instructions) {
    return NextResponse.json({ error: "Nom, spécialité et instructions sont obligatoires." }, { status: 400 });
  }

  const key = `${slug(name) || "agent"}-${Math.random().toString(36).slice(2, 6)}`;

  const agent = await prisma.teamAgent.create({
    data: { organizationId: session.organizationId, key, name, specialty, instructions, engine, role: "SPECIALIST", isSystem: false },
  });

  return NextResponse.json({ id: agent.id }, { status: 201 });
}
