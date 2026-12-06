/**
 * Mise à jour du schéma ADDITIVE et idempotente (CREATE ... IF NOT EXISTS).
 *
 * Remplace `prisma db push` au build : aucune table, colonne ou donnée existante
 * n'est modifiée ni supprimée. Ne fait que créer les tables de l'Équipe IA si
 * elles n'existent pas encore.
 */
import { PrismaClient } from "@prisma/client";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "TeamAgent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "specialty" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'SPECIALIST',
    "engine" TEXT NOT NULL DEFAULT 'auto',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isSystem" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TeamAgent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TeamAgent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "TeamAgent_organizationId_key_key" ON "TeamAgent"("organizationId", "key")`,
  `CREATE INDEX IF NOT EXISTS "TeamAgent_organizationId_idx" ON "TeamAgent"("organizationId")`,

  `CREATE TABLE IF NOT EXISTS "Mission" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "plan" JSONB,
    "finalResult" TEXT,
    "provider" TEXT,
    "model" TEXT,
    "error" TEXT,
    "conversationId" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Mission_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Mission_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "Mission_organizationId_createdAt_idx" ON "Mission"("organizationId", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "Mission_userId_idx" ON "Mission"("userId")`,

  `CREATE TABLE IF NOT EXISTS "MissionTask" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "agentId" TEXT,
    "agentName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "output" TEXT,
    "error" TEXT,
    "provider" TEXT,
    "model" TEXT,
    "durationMs" INTEGER,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MissionTask_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MissionTask_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "MissionTask_missionId_idx" ON "MissionTask"("missionId")`,

  `CREATE TABLE IF NOT EXISTS "MissionEvent" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT 'info',
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MissionEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MissionEvent_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "MissionEvent_missionId_createdAt_idx" ON "MissionEvent"("missionId", "createdAt")`,
];

const url = process.env.DATABASE_URL || process.env.POSTGRES_PRISMA_URL;

if (!url) {
  console.warn("[ensure-schema] Aucune URL de base de données : étape ignorée.");
  process.exit(0);
}

const prisma = new PrismaClient({ datasources: { db: { url } } });

try {
  for (const statement of STATEMENTS) {
    await prisma.$executeRawUnsafe(statement);
  }
  console.log(`[ensure-schema] ${STATEMENTS.length} instructions additives appliquées.`);
} catch (error) {
  console.error("[ensure-schema] Échec :", error instanceof Error ? error.message : error);
  process.exit(1);
} finally {
  await prisma.$disconnect();
}
