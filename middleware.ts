import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

/**
 * Protège toutes les pages /dashboard et /onboarding :
 * sans session valide, redirection vers la page de connexion.
 */
export async function middleware(request: NextRequest) {
  const token = request.cookies.get("nl_agent_session")?.value;
  const secret = process.env.AUTH_SECRET;

  let valid = false;

  if (token && secret) {
    try {
      await jwtVerify(token, new TextEncoder().encode(secret));
      valid = true;
    } catch {
      valid = false;
    }
  }

  if (!valid) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/onboarding/:path*"],
};
