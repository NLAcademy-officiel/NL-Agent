import { prisma } from "@/lib/database/prisma";

function allowList() {
  return (process.env.PLATFORM_ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/** Vrai si la session appartient à un administrateur (rôle PLATFORM_ADMIN ou e-mail de PLATFORM_ADMIN_EMAILS). */
export async function isPlatformAdminSession(session: { userId: string; role: string }) {
  if (session.role === "PLATFORM_ADMIN") return true;

  const list = allowList();
  if (list.length === 0) return false;

  const account = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { email: true },
  });

  return Boolean(account && list.includes(account.email.toLowerCase()));
}
