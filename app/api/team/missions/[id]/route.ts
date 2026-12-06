import { NextResponse } from "next/server";

import { guardTeam } from "@/lib/team/guard";
import { loadMissionDetail, visibilityScope } from "@/lib/team/store";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const guard = await guardTeam({ bucket: "detail", limit: 120, requireSubscription: false });
  if ("response" in guard) return guard.response;

  const mission = await loadMissionDetail(params.id, visibilityScope(guard.session));

  if (!mission) {
    return NextResponse.json({ error: "Mission introuvable." }, { status: 404 });
  }

  return NextResponse.json({ mission });
}
