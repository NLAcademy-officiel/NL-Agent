import { prisma } from "@/lib/database/prisma";
import { getAuthenticatedSession } from "@/lib/auth/guard";

export async function getInternalAdminSession() {
  const session = await getAuthenticatedSession();
  if (!session) return null;
  if (session.role === "PLATFORM_ADMIN") return session;

  const allowlist = (process.env.PLATFORM_ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (!allowlist.length) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { email: true }
  });
  return user && allowlist.includes(user.email.toLowerCase()) ? session : null;
}
