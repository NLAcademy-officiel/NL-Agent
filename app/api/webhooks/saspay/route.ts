import { NextResponse } from "next/server";

/**
 * SasPay webhook endpoint — initial connectivity stage.
 *
 * GET/HEAD are intentionally public so the provider can verify that the
 * configured endpoint is reachable.
 *
 * POST currently acknowledges valid JSON but DOES NOT activate subscriptions
 * or change payment state. Payment processing must remain disabled until the
 * official SasPay signature scheme and event payload have been confirmed.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 64 * 1024;

function healthResponse() {
  return NextResponse.json(
    { ok: true, service: "NL-Agent SasPay webhook", status: "ready" },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function GET() {
  return healthResponse();
}

export async function HEAD() {
  return new Response(null, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
      "X-Webhook-Status": "ready",
    },
  });
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);

  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Payload too large." },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
  }

  let rawBody: string;

  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Unable to read request body." },
      { status: 400 }
    );
  }

  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Payload too large." },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
  }

  let payload: unknown;

  try {
    payload = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Do not log payment details, personal data, tokens, or the full payload.
  const eventName =
    typeof payload === "object" && payload !== null && "event" in payload &&
    typeof (payload as { event?: unknown }).event === "string"
      ? (payload as { event: string }).event.slice(0, 100)
      : "unidentified";

  console.info("[SasPay webhook] Delivery received; processing is not enabled.", {
    event: eventName,
  });

  // Deliberately acknowledge receipt only. No subscription/payment mutation
  // is allowed until SasPay's official signature and payload format are set.
  return NextResponse.json(
    { ok: true, received: true, processed: false },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
