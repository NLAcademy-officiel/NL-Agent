import { NextResponse } from "next/server";
import OpenAI from "openai";

import { prisma } from "@/lib/database/prisma";
import { getAuthenticatedSession } from "@/lib/auth/guard";
import {
  SUBSCRIPTION_REQUIRED_MESSAGE,
  getOrganizationAccess,
  isBillingBypassUser,
} from "@/lib/billing/organization-access";
import {
  AI_MODEL,
  AI_TEMPERATURE,
  MAX_MESSAGE_LENGTH,
  buildSystemPrompt,
  getAgentKnowledge,
  getRecentHistory,
} from "@/lib/ai/agent";
import { fallbackReply } from "@/lib/ai/fallback";
import { rateLimit } from "@/lib/security/rate-limit";

/* Sans clé OpenAI, l'agent répond quand même grâce au mode de secours. */
const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      timeout: 60_000,
      maxRetries: 1,
    })
  : null;

/**
 * POST /api/agent/chat
 *
 * Chat du tableau de bord. La réponse est envoyée en streaming (texte brut)
 * pour un affichage progressif, comme ChatGPT / Claude.
 * L'identifiant de la conversation est renvoyé dans l'en-tête
 * `X-Conversation-Id`.
 */
export async function POST(request: Request) {
  try {
    const session = await getAuthenticatedSession();

    if (!session) {
      return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
    }

    const limit = rateLimit(`agent-chat:${session.userId}`, 30, 60_000);

    if (!limit.ok) {
      return NextResponse.json(
        { error: "Trop de messages. Réessayez dans quelques instants." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }

    // Contrôle d'abonnement côté serveur (jamais d'après un statut envoyé par le navigateur).
    if (!(await isBillingBypassUser(session))) {
      const access = await getOrganizationAccess(session.organizationId);

      if (!access.allowed) {
        return NextResponse.json(
          { error: SUBSCRIPTION_REQUIRED_MESSAGE, code: "SUBSCRIPTION_REQUIRED", reason: access.reason },
          { status: 402 }
        );
      }
    }

    let body: Record<string, unknown>;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
    }

    const message = String(body.message ?? "").trim();

    if (!message) {
      return NextResponse.json({ error: "Le message est obligatoire." }, { status: 400 });
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json(
        { error: `Le message ne doit pas dépasser ${MAX_MESSAGE_LENGTH} caractères.` },
        { status: 400 }
      );
    }

    const agent = await prisma.agent.findFirst({
      where: { organizationId: session.organizationId, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
    });

    if (!agent) {
      return NextResponse.json(
        { error: "Aucun agent actif n'est configuré." },
        { status: 404 }
      );
    }

    /* Contact du testeur (propre à l'utilisateur connecté) */
    const visitorId = `dashboard-${session.userId}`;

    let contact = await prisma.contact.findFirst({
      where: { organizationId: session.organizationId, visitorId },
    });

    if (!contact) {
      contact = await prisma.contact.create({
        data: {
          organizationId: session.organizationId,
          visitorId,
          name: "Test dashboard",
        },
      });
    }

    let channel = await prisma.channel.findFirst({
      where: { organizationId: session.organizationId, type: "WEBSITE" },
      orderBy: { createdAt: "asc" },
    });

    if (!channel) {
      channel = await prisma.channel.create({
        data: {
          organizationId: session.organizationId,
          type: "WEBSITE",
          name: "Dashboard Chat",
          isActive: true,
        },
      });
    }

    /* Conversation : celle demandée si elle appartient au testeur, sinon nouvelle */
    const requestedId = typeof body.conversationId === "string" ? body.conversationId : "";

    let conversation = requestedId
      ? await prisma.conversation.findFirst({
          where: {
            id: requestedId,
            organizationId: session.organizationId,
            contactId: contact.id,
          },
        })
      : null;

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          organizationId: session.organizationId,
          agentId: agent.id,
          channelId: channel.id,
          contactId: contact.id,
          status: "OPEN",
        },
      });
    }

    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        direction: "INBOUND",
        type: "TEXT",
        senderType: "CONTACT",
        content: message,
        metadata: { source: "dashboard" },
      },
    });

    const knowledge = await getAgentKnowledge(agent.id);
    const conversationId = conversation.id;

    let stream: AsyncIterable<{
      choices: { delta?: { content?: string | null } }[];
    }> | null = null;

    if (openai) {
      try {
        const [systemPrompt, history] = await Promise.all([
          buildSystemPrompt(agent, knowledge),
          getRecentHistory(conversation.id),
        ]);

        stream = await openai.chat.completions.create({
          model: AI_MODEL,
          temperature: AI_TEMPERATURE,
          stream: true,
          messages: [{ role: "system", content: systemPrompt }, ...history],
        });
      } catch (error) {
        console.error("OpenAI unavailable, using fallback:", error);
      }
    }

    const encoder = new TextEncoder();
    let fullReply = "";

    const readable = new ReadableStream({
      async start(controller) {
        try {
          if (!stream) {
            throw new Error("OpenAI indisponible");
          }

          for await (const chunk of stream) {
            const delta = chunk.choices[0]?.delta?.content ?? "";

            if (delta) {
              fullReply += delta;
              controller.enqueue(encoder.encode(delta));
            }
          }
        } catch (error) {
          console.error("Agent chat stream error:", error);

          if (!fullReply) {
            fullReply = fallbackReply(message, { agentName: agent.name, knowledge });
            controller.enqueue(encoder.encode(fullReply));
          }
        } finally {
          const reply = fullReply.trim();

          if (reply) {
            try {
              await prisma.message.create({
                data: {
                  conversationId,
                  direction: "OUTBOUND",
                  type: "TEXT",
                  senderType: "AGENT",
                  content: reply,
                  metadata: { source: "dashboard", model: AI_MODEL },
                },
              });

              await prisma.conversation.update({
                where: { id: conversationId },
                data: { updatedAt: new Date() },
              });
            } catch (error) {
              console.error("Agent chat save error:", error);
            }
          }

          controller.close();
        }
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
        "X-Conversation-Id": conversationId,
        "X-NL-Mode": stream ? "ai" : "fallback",
      },
    });
  } catch (error) {
    console.error("Agent chat error:", error);

    return NextResponse.json(
      { error: "Une erreur est survenue lors de la génération de la réponse." },
      { status: 500 }
    );
  }
}
