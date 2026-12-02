import PublicChat from "@/components/chat/PublicChat";
import { getAuthenticatedSession } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

/**
 * Accueil : le chat NL Agent, ouvert à tous sans compte.
 * La présentation du produit est sur /presentation.
 */
export default async function HomePage() {
  const session = await getAuthenticatedSession();

  return <PublicChat loggedIn={Boolean(session)} />;
}
