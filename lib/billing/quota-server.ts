import { createHmac, timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { getOrganizationAccess, isBillingBypassUser } from "@/lib/billing/organization-access";
import {
  QUOTA_REACHED_CODE,
  QUOTA_WINDOW_MS,
  TIER_LABEL,
  evaluateWindow,
  limitFor,
  tierForAccess,
  type QuotaTier,
  type QuotaWindow,
} from "@/lib/billing/quota";
import { prisma } from "@/lib/database/prisma";
import { clientIp } from "@/lib/security/rate-limit";

type SessionLike = { userId: string; organizationId: string; role: string } | null;

export type QuotaResult =
  | { allowed: true; tier: QuotaTier; limit: number; remaining: number; setCookie?: string }
  | { allowed: false; tier: QuotaTier; limit: number; resetAt: number; setCookie?: string };

const COOKIE = "nl_quota";

/* ---------------- visiteurs : cookie signé + garde-fou par IP ---------------- */

function sign(payload: string) {
  const secret = process.env.AUTH_SECRET;
  return secret ? createHmac("sha256", secret).update(payload).digest("base64url") : "";
}

function readCookie(request: Request): QuotaWindow | null {
  const raw = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`));

  if (!raw) return null;

  const value = raw.slice(COOKIE.length + 1);
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return null;

  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (!expected || a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { s?: unknown; u?: unknown };
    if (typeof data.s !== "number" || typeof data.u !== "number") return null;
    return { start: data.s, used: data.u };
  } catch {
    return null;
  }
}

function writeCookie(window: QuotaWindow, now: number) {
  const payload = Buffer.from(JSON.stringify({ s: window.start, u: window.used })).toString("base64url");
  const signature = sign(payload);
  if (!signature) return undefined;

  const maxAge = Math.max(60, Math.ceil((window.start + QUOTA_WINDOW_MS - now) / 1000));
  return `${COOKIE}=${payload}.${signature}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax; Secure`;
}

// Garde-fou par IP (mémoire d'instance) : limite large car plusieurs personnes partagent souvent une IP mobile.
const ipWindows = new Map<string, QuotaWindow>();

function visitorQuota(request: Request, units: number, tier: QuotaTier, limit: number): QuotaResult {
  const now = Date.now();

  const byCookie = evaluateWindow(readCookie(request), now, units, limit);
  const ipKey = clientIp(request);
  const byIp = evaluateWindow(ipWindows.get(ipKey) ?? null, now, units, limit * 5);

  if (ipWindows.size > 5000) ipWindows.clear();

  if (!byCookie.allowed) {
    return { allowed: false, tier, limit, resetAt: byCookie.resetAt, setCookie: writeCookie(byCookie.window, now) };
  }

  if (!byIp.allowed) {
    return { allowed: false, tier, limit, resetAt: byIp.resetAt };
  }

  ipWindows.set(ipKey, byIp.window);

  return {
    allowed: true,
    tier,
    limit,
    remaining: byCookie.remaining,
    setCookie: writeCookie(byCookie.window, now),
  };
}

/* ---------------- organisations : fenêtre enregistrée en base (table Usage) ---------------- */

async function organizationQuota(
  organizationId: string,
  units: number,
  tier: QuotaTier,
  limit: number
): Promise<QuotaResult> {
  const now = new Date();

  let window = await prisma.usage.findFirst({
    where: { organizationId, periodEnd: { gt: now } },
    orderBy: { periodStart: "desc" },
  });

  if (!window) {
    window = await prisma.usage.create({
      data: {
        organizationId,
        periodStart: now,
        periodEnd: new Date(now.getTime() + QUOTA_WINDOW_MS),
        aiRequests: 0,
      },
    });
  }

  // Incrément atomique : ne passe que s'il reste assez d'unités.
  const updated = await prisma.usage.updateMany({
    where: { id: window.id, aiRequests: { lte: limit - units } },
    data: { aiRequests: { increment: units }, messages: { increment: 1 } },
  });

  if (updated.count === 1) {
    return { allowed: true, tier, limit, remaining: Math.max(0, limit - window.aiRequests - units) };
  }

  return { allowed: false, tier, limit, resetAt: window.periodEnd.getTime() };
}

/** Consomme des unités de quota. En cas de panne de base de données, la conversation n'est pas bloquée. */
export async function consumeQuota(input: {
  request: Request;
  session: SessionLike;
  units: number;
}): Promise<QuotaResult> {
  const { request, session, units } = input;

  try {
    if (!session) {
      return visitorQuota(request, units, "visitor", limitFor("visitor"));
    }

    const bypass = await isBillingBypassUser(session);
    const access = bypass ? { allowed: true, planName: null } : await getOrganizationAccess(session.organizationId);
    const tier = tierForAccess(access, bypass);

    if (tier === "unlimited") return { allowed: true, tier, limit: Infinity, remaining: Infinity };
    if (tier === "visitor") return visitorQuota(request, units, tier, limitFor(tier));

    return await organizationQuota(session.organizationId, units, tier, limitFor(tier));
  } catch (error) {
    console.error("Quota check failed (allowing request):", error instanceof Error ? error.message : "inconnue");
    return { allowed: true, tier: "visitor", limit: 0, remaining: 0 };
  }
}

/** Réponse HTTP 429 standard quand le quota est atteint. */
export function quotaReachedResponse(result: Extract<QuotaResult, { allowed: false }>) {
  const retryAfter = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
  const headers: Record<string, string> = { "Retry-After": String(retryAfter) };
  if (result.setCookie) headers["Set-Cookie"] = result.setCookie;

  return NextResponse.json(
    {
      error: `Vous avez atteint votre quota d'utilisation (offre ${TIER_LABEL[result.tier]}). Mettez à niveau pour continuer maintenant.`,
      code: QUOTA_REACHED_CODE,
      resetAt: new Date(result.resetAt).toISOString(),
      tier: result.tier,
      limit: result.limit,
    },
    { status: 429, headers }
  );
}
