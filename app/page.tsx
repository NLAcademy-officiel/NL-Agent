import ChatApp from "@/components/chat/ChatApp";
import { getAuthenticatedSession } from "@/lib/auth/guard";
import { prisma } from "@/lib/database/prisma";

export const dynamic = "force-dynamic";

/**
 * Accueil : le chat NL Agent, ouvert à tous sans compte.
 * La présentation du produit est sur /presentation.
 */
export default async function HomePage() {
  const session = await getAuthenticatedSession();

  let user: { name: string | null; email: string } | null = null;

  if (session) {
    try {
      user = await prisma.user.findUnique({
        where: { id: session.userId },
        select: { name: true, email: true },
      });
    } catch (error) {
      // Le chat reste utilisable même si la base est indisponible.
      console.error("Home: unable to load user:", error);
    }
  }

  return <ChatApp loggedIn={Boolean(session)} user={user} />;
}
