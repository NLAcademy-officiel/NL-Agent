import { NextResponse } from "next/server";

import { prisma } from "@/lib/database/prisma";
import { canManageTeam, guardTeam } from "@/lib/team/guard";

export const runtime = "nodejs";

const ENGINES = ["auto", "nvidia", "openai"];

/** Modifie un agent (nom, spécialité, instructions, moteur, statut). */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const guard = await guardTeam({ bucket: "agents-write", limit: 30, requireSubscription: false });
  if ("response" in guard) return guard.response;

  const { session } = guard;
  if (!canManageTeam(session.role)) {
    return NextResponse.json({ error: "Action réservée aux administrateurs." }, { status: 403 });
  }

  const agent = await prisma.teamAgent.findFirst({
    where: { id: params.id, organizationId: session.organizationId },
  });
  if (!agent) return NextResponse.json({ error: "Agent introuvable." }, { status: 404 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const data: { name?: string; specialty?: string; instructions?: string; engine?: string; isActive?: boolean } = {};

  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim().slice(0, 60);
  if (typeof body.specialty === "string" && body.specialty.trim()) data.specialty = body.specialty.trim().slice(0, 200);
  if (typeof body.instructions === "string" && body.instructions.trim()) data.instructions = body.instructions.trim().slice(0, 4000);
  if (typeof body.engine === "string" && ENGINES.includes(body.engine)) data.engine = body.engine;
  if (typeof body.isActive === "boolean") data.isActive = body.isActive;

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Aucune modification valide." }, { status: 400 });
  }

  // Une équipe sans Directeur actif ne peut pas fonctionner.
  if (data.isActive === false && agent.role === "DIRECTOR") {
    return NextResponse.json({ error: "Le Directeur IA ne peut pas être désactivé." }, { status: 400 });
  }

  await prisma.teamAgent.update({ where: { id: agent.id }, data });
  return NextResponse.json({ ok: true });
}

/** Supprime un spécialiste personnalisé (les agents par défaut se désactivent seulement). */
export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const guard = await guardTeam({ bucket: "agents-write", limit: 30, requireSubscription: false });
  if ("response" in guard) return guard.response;

  const { session } = guard;
  if (!canManageTeam(session.role)) {
    return NextResponse.json({ error: "Action réservée aux administrateurs." }, { status: 403 });
  }

  const agent = await prisma.teamAgent.findFirst({
    where: { id: params.id, organizationId: session.organizationId },
  });
  if (!agent) return NextResponse.json({ error: "Agent introuvable." }, { status: 404 });

  if (agent.isSystem) {
    return NextResponse.json({ error: "Les agents par défaut se désactivent mais ne se suppriment pas." }, { status: 400 });
  }

  await prisma.teamAgent.delete({ where: { id: agent.id } });
  return NextResponse.json({ ok: true });
}
