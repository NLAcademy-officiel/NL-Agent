import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/database/prisma";
import { DEFAULT_TEAM } from "@/lib/team/defaults";
import type { AgentLite, MissionStore, TaskRow, TaskStatus } from "@/lib/team/orchestrator";

/** Crée l'équipe par défaut si l'organisation n'en a pas encore (idempotent). */
export async function ensureTeam(organizationId: string) {
  const existing = await prisma.teamAgent.count({ where: { organizationId } });

  if (existing === 0) {
    await prisma.teamAgent.createMany({
      data: DEFAULT_TEAM.map((agent) => ({ ...agent, organizationId, isSystem: true })),
      skipDuplicates: true,
    });
  }

  return prisma.teamAgent.findMany({
    where: { organizationId },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
  });
}

export function toAgentLite(agent: {
  id: string;
  key: string;
  name: string;
  specialty: string;
  instructions: string;
  engine: string;
}): AgentLite {
  return {
    id: agent.id,
    key: agent.key,
    name: agent.name,
    specialty: agent.specialty,
    instructions: agent.instructions,
    engine: agent.engine,
  };
}

function toTaskRow(task: {
  id: string;
  agentId: string | null;
  agentName: string;
  title: string;
  instructions: string;
  status: string;
  attempts: number;
  output: string | null;
}): TaskRow {
  return {
    id: task.id,
    agentId: task.agentId,
    agentName: task.agentName,
    title: task.title,
    instructions: task.instructions,
    status: task.status as TaskStatus,
    attempts: task.attempts,
    output: task.output,
  };
}

/** Stockage Prisma d'une mission. Chaque requête est bornée à la mission. */
export function prismaMissionStore(missionId: string): MissionStore {
  return {
    async updateMission(patch) {
      await prisma.mission.update({ where: { id: missionId }, data: patch as Prisma.MissionUpdateInput });
    },
    async createTasks(tasks) {
      await prisma.missionTask.createMany({ data: tasks.map((t) => ({ ...t, missionId })) });
      const rows = await prisma.missionTask.findMany({ where: { missionId }, orderBy: { position: "asc" } });
      return rows.map(toTaskRow);
    },
    async listTasks() {
      const rows = await prisma.missionTask.findMany({ where: { missionId }, orderBy: { position: "asc" } });
      return rows.map(toTaskRow);
    },
    async updateTask(id, patch) {
      await prisma.missionTask.updateMany({ where: { id, missionId }, data: patch as Prisma.MissionTaskUpdateManyMutationInput });
    },
    async addEvent(level, type, message) {
      await prisma.missionEvent.create({ data: { missionId, level, type, message: message.slice(0, 1000) } });
    },
  };
}

/** Détail d'une mission, borné à l'organisation (isolation des données). */
export async function loadMissionDetail(
  missionId: string,
  scope: { organizationId: string; userId?: string }
) {
  return prisma.mission.findFirst({
    where: {
      id: missionId,
      organizationId: scope.organizationId,
      ...(scope.userId ? { userId: scope.userId } : {}),
    },
    include: {
      tasks: { orderBy: { position: "asc" } },
      events: { orderBy: { createdAt: "asc" }, take: 200 },
    },
  });
}

/** Les simples membres ne voient que leurs missions ; propriétaires/admins voient l'organisation. */
export function visibilityScope(session: { organizationId: string; userId: string; role: string }) {
  return {
    organizationId: session.organizationId,
    userId: session.role === "MEMBER" ? session.userId : undefined,
  };
}
