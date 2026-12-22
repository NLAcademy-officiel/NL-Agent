import { NextResponse } from "next/server";

import { recordVisit } from "@/lib/analytics/visits";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|monitor|uptime/i;
const done = () => new NextResponse(null, { status: 204 });

/** Enregistre l'arrivée d'un visiteur (une fois par session de navigation). */
export async function POST(request: Request) {
  if (!rateLimit(`track:${clientIp(request)}`, 30, 60_000).ok) return done();
  if (BOT.test(request.headers.get("user-agent") ?? "")) return done();

  const body = (await request.json().catch(() => null)) as { visitorId?: unknown; path?: unknown } | null;
  const visitorId = typeof body?.visitorId === "string" ? body.visitorId : "";
  const path = typeof body?.path === "string" ? body.path.slice(0, 200) : "";

  if (!/^[a-zA-Z0-9-]{8,64}$/.test(visitorId) || !path.startsWith("/")) return done();

  // Les espaces privés et l'API ne comptent pas comme des visites.
  if (["/admin", "/api", "/dashboard"].some((p) => path.startsWith(p))) return done();

  let referrer: string | null = null;
  try {
    const ref = request.headers.get("referer");
    if (ref) referrer = new URL(ref).hostname.slice(0, 100);
  } catch {
    referrer = null;
  }

  try {
    await recordVisit({ visitorId, path, referrer });
  } catch (error) {
    console.error("Track error:", error instanceof Error ? error.message : "inconnue");
  }

  return done();
}
