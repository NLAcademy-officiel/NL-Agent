import { NextResponse } from "next/server";
import OpenAI from "openai";

import { prisma } from "@/lib/database/prisma";
import { getOrganizationAccess } from "@/lib/billing/organization-access";
import {
  AI_MODEL,
  AI_TEMPERATURE,
  MAX_MESSAGE_LENGTH,
  buildSystemPrompt,
  getAgentKnowledge,
  getRecentHistory,
} from "@/lib/ai/agent";
import { fallbackReply } from "@/lib/ai/fallback";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";

/* Sans clé OpenAI, l'agent répond quand même grâce au mode de secours. */
const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
      timeout: 30_000,
      maxRetries: 1,
    })
  : null;

/*
 * Le widget est intégré sur les sites des clients : l'API doit accepter
 * les requêtes d'autres domaines (CORS). L'accès reste contrôlé par le
 * widgetId, la limite de requêtes et la validation des entrées.
 */
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { ...CORS_HEADERS, ...extra },
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

function cleanString(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(request: Request) {
  try {
    /* 1. Limite de requêtes : 20 messages / minute / IP */
    const limit = rateLimit(`public-chat:${clientIp(request)}`, 20, 60_000);

    if (!limit.ok) {
      return json(
        { error: "Trop de messages. Réessayez dans quelques instants." },
        429,
        { "Retry-After": String(limit.retryAfter) }
      );
    }

    /* 2. Lecture et validation du body */
    let body: Record<string, unknown>;

    try {
      body = await request.json();
    } catch {
      return json({ error: "Requête invalide." }, 400);
    }

    const message = cleanString(body.message, MAX_MESSAGE_LENGTH + 1);
    const widgetId = cleanString(body.widgetId);
    const conversationId = cleanString(body.conversationId);
    const name = cleanString(body.name);
    const email = cleanString(body.email).toLowerCase();
    const phone = cleanString(body.phone, 50);
    const whatsappId = cleanString(body.whatsappId, 50);
    const visitorId = cleanString(body.visitorId, 100);

    if (!message) {
      return json({ error: "Le message est obligatoire." }, 400);
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return json(
        { error: `Le message ne doit pas dépasser ${MAX_MESSAGE_LENGTH} caractères.` },
        400
      );
    }

    if (!widgetId) {
      return json({ error: "widgetId est obligatoire." }, 400);
    }

    /* 3. Canal et organisation via le widgetId */
    const channel = await prisma.channel.findFirst({
      where: { widgetId, type: "WEBSITE", isActive: true },
      include: { organization: true },
    });

    if (!channel) {
      return json({ error: "Widget invalide ou désactivé." }, 404);
    }

    const organization = channel.organization;

    /* 3b. Abonnement de l'organisation (les visiteurs ne voient jamais de message de facturation) */
    const access = await getOrganizationAccess(organization.id);

    if (!access.allowed) {
      return json(
        {
          reply:
            "Cet assistant est momentanément indisponible. Merci de réessayer plus tard ou de contacter directement l'entreprise.",
          mode: "unavailable",
        },
        200
      );
    }

    /* 4. Agent actif */
    const agent = await prisma.agent.findFirst({
      where: { organizationId: organization.id, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
    });

    if (!agent) {
      return json({ error: "Aucun agent actif n'est configuré." }, 404);
    }

    /* 5. Contact : e-mail, puis téléphone, WhatsApp, puis visiteur anonyme */
    let contact = null;

    if (email) {
      contact = await prisma.contact.findFirst({
        where: { organizationId: organization.id, email },
      });
    }
    if (!contact && phone) {
      contact = await prisma.contact.findFirst({
        where: { organizationId: organization.id, phone },
      });
    }
    if (!contact && whatsappId) {
      contact = await prisma.contact.findFirst({
        where: { organizationId: organization.id, whatsappId },
      });
    }
    if (!contact && visitorId) {
      contact = await prisma.contact.findFirst({
        where: { organizationId: organization.id, visitorId },
      });
    }

    if (!contact) {
      contact = await prisma.contact.create({
        data: {
          organizationId: organization.id,
          name: name || null,
          email: email || null,
          phone: phone || null,
          whatsappId: whatsappId || null,
          visitorId: visitorId || null,
          metadata: { source: "public_chat" },
        },
      });
    } else if (name || email || phone || whatsappId) {
      contact = await prisma.contact.update({
        where: { id: contact.id },
        data: {
          ...(name ? { name } : {}),
          ...(email ? { email } : {}),
          ...(phone ? { phone } : {}),
          ...(whatsappId ? { whatsappId } : {}),
        },
      });
    }

    /* 6. Lead (un seul par contact) */
    const lead = await prisma.lead.upsert({
      where: { contactId: contact.id },
      update: {},
      create: {
        organizationId: organization.id,
        contactId: contact.id,
        status: "NEW",
        source: "PUBLIC_CHAT",
      },
    });

    /* 7. Conversation : celle fournie, sinon une conversation ouverte, sinon nouvelle */
    let conversation = null;

    if (conversationId) {
      conversation = await prisma.conversation.findFirst({
        where: {
          id: conversationId,
          organizationId: organization.id,
          contactId: contact.id,
          channelId: channel.id,
        },
      });
    }

    if (!conversation) {
      conversation = await prisma.conversation.findFirst({
        where: {
          organizationId: organization.id,
          contactId: contact.id,
          channelId: channel.id,
          status: { in: ["OPEN", "PENDING"] },
        },
        orderBy: { updatedAt: "desc" },
      });
    }

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          organizationId: organization.id,
          agentId: agent.id,
          channelId: channel.id,
          contactId: contact.id,
          status: "OPEN",
        },
      });
    } else if (conversation.agentId !== agent.id) {
      conversation = await prisma.conversation.update({
        where: { id: conversation.id },
        data: { agentId: agent.id },
      });
    }

    /* 8. Enregistrement du message du visiteur */
    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        direction: "INBOUND",
        type: "TEXT",
        senderType: "CONTACT",
        content: message,
        metadata: { source: "public_chat" },
      },
    });

    /* 9. Réponse : OpenAI si disponible, sinon mode de secours */
    const knowledge = await getAgentKnowledge(agent.id);

    let reply: string | null = null;
    let mode: "ai" | "fallback" = "ai";

    if (openai) {
      try {
        const [systemPrompt, history] = await Promise.all([
          buildSystemPrompt(agent, knowledge),
          getRecentHistory(conversation.id),
        ]);

        const completion = await openai.chat.completions.create({
          model: AI_MODEL,
          temperature: AI_TEMPERATURE,
          messages: [{ role: "system", content: systemPrompt }, ...history],
        });

        reply = completion.choices[0]?.message?.content?.trim() || null;
      } catch (error) {
        console.error("OpenAI unavailable, using fallback:", error);
      }
    }

    if (!reply) {
      mode = "fallback";
      reply = fallbackReply(message, { agentName: agent.name, knowledge });
    }

    /* 10. Enregistrement de la réponse */
    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        direction: "OUTBOUND",
        type: "TEXT",
        senderType: "AGENT",
        content: reply,
        metadata: { source: "public_chat", mode, ...(mode === "ai" ? { model: AI_MODEL } : {}) },
      },
    });

    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    });

    return json({
      success: true,
      conversationId: conversation.id,
      contactId: contact.id,
      leadId: lead.id,
      agent: { id: agent.id, name: agent.name },
      mode,
      reply,
    });
  } catch (error) {
    console.error("Public chat error:", error);

    return json(
      { error: "Une erreur est survenue lors de la génération de la réponse." },
      500
    );
  }
}
