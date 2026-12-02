import { cookies } from "next/headers";

import { getSession, getSessionCookieName } from "@/lib/auth/session";

/** Retourne la session de l'utilisateur connecté, ou null. */
export async function getAuthenticatedSession() {
  const token = cookies().get(getSessionCookieName())?.value;
  return getSession(token);
}
