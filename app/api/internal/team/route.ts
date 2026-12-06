import { NextResponse } from "next/server";
import OpenAI from "openai";
import { getInternalAdminSession } from "@/lib/internal/access";
import { prisma } from "@/lib/database/prisma";
import { INTERNAL_AGENTS, findInternalAgent, routeToSpecialist, buildCoordinationPlan } from "@/lib/internal/team";

export const runtime = "nodejs";
const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 45_000, maxRetries: 0 })
  : null;

function buildSimulationAnswer(agent: typeof INTERNAL_AGENTS[number], task: string) {
  const lowerTask = task.toLowerCase();
  const risks = [
    "Aucune publication, transaction, dépense ou modification de production n'est exécutée.",
    "Les données opérationnelles et les résultats chiffrés doivent être vérifiés avant toute décision."
  ];
  let workPlan: string[];
  switch (agent.id) {
    case "commercial":
      workPlan = ["Identifier la cible et le besoin client", "Construire une proposition de valeur et une offre claire", "Préparer un message de prospection et un suivi", "Définir des indicateurs : contacts, réponses, rendez-vous et conversions"];
      break;
    case "marketing":
    case "social":
      workPlan = ["Définir l'objectif, la cible et le message central", "Préparer les formats et le calendrier de diffusion", "Associer un appel à l'action mesurable à chaque contenu", "Suivre portée, engagement, clics et demandes entrantes"];
      break;
    case "technology":
      workPlan = ["Reproduire le besoin et préciser le résultat attendu", "Identifier les composants et dépendances concernés", "Établir une solution minimale et les tests de non-régression", "Valider en environnement de prévisualisation avant toute mise en production"];
      break;
    case "finance":
      workPlan = ["Lister les données financières disponibles et celles qui manquent", "Séparer coûts fixes, coûts variables et hypothèses", "Construire un budget prévisionnel avec scénarios", "Faire valider les montants et justificatifs par un responsable"];
      break;
    case "education":
      workPlan = ["Définir le public, les prérequis et la compétence visée", "Découper le parcours en objectifs et activités pratiques", "Prévoir une évaluation et un retour apprenant", "Mesurer progression, achèvement et maîtrise des compétences"];
      break;
    case "afripay":
      workPlan = ["Vérifier les pays, devises, taux et frais applicables", "Contrôler l'identité et la cohérence des informations de transfert", "Mettre le dossier en attente de validation opérateur", "Conserver une preuve et notifier uniquement après confirmation humaine"];
      break;
    case "support":
      workPlan = ["Reformuler la demande et identifier l'urgence", "Vérifier les informations du dossier sans exposer de données tierces", "Proposer une réponse ou une procédure de résolution", "Escalader les cas financiers, juridiques ou sensibles"];
      break;
    case "strategy":
      workPlan = ["Formuler le problème et l'opportunité", "Évaluer la demande, les ressources et les risques", "Comparer une expérimentation légère à un déploiement complet", "Définir des critères de décision et une date de revue"];
      break;
    default:
      workPlan = ["Clarifier l'objectif et le résultat attendu", "Identifier le pôle responsable et les dépendances", "Découper la mission en étapes vérifiables", "Consolider les livrables et les validations nécessaires"];
  }

  const detectedTopics = agent.keywords.filter((keyword) => lowerTask.includes(keyword));
  return [
    "MODE SIMULATION — RÉSULTAT DE DÉMONSTRATION",
    "Ce contenu est produit par des règles locales de test, pas par un modèle IA. Il ne constitue pas une analyse métier finalisée.",
    "",
    `Agent sélectionné : ${agent.name} — ${agent.department}`,
    `Mission reçue : ${task}`,
    detectedTopics.length ? `Mots-clés détectés : ${detectedTopics.join(", ")}` : "Aucun mot-clé métier spécifique détecté : une clarification pourra être utile.",
    "",
    "Plan de traitement proposé :",
    ...workPlan.map((step, index) => `${index + 1}. ${step}`),
    "",
    "Contrôles et limites :",
    ...risks.map((risk) => `• ${risk}`),
    "",
    "Étape suivante : remplacer ce résultat de démonstration par une exécution IA réelle lorsque le service OpenAI sera disponible, puis faire valider toute action externe."
  ].join("\n");
}

export async function GET() {
  const session = await getInternalAdminSession();
  if (!session) return NextResponse.json({ error: "Accès réservé à l'équipe de direction NLAcademy." }, { status: 403 });

  const [missions, totalMissions] = await Promise.all([
    prisma.internalMission.findMany({
      where: { createdByUserId: session.userId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true, requestedAgentId: true, assignedAgentId: true,
        assignedAgentName: true, department: true, task: true,
        answer: true, status: true, executionMode: true,
        errorMessage: true, requiresHumanApproval: true, createdAt: true,
        steps: {
          orderBy: { position: "asc" },
          select: { id: true, agentId: true, agentName: true, department: true, position: true, status: true, output: true, executionMode: true, errorMessage: true, startedAt: true, completedAt: true }
        }
      }
    }),
    prisma.internalMission.count({ where: { createdByUserId: session.userId } })
  ]);

  return NextResponse.json({
    company: "NLAcademy",
    agents: INTERNAL_AGENTS.map(({ systemPrompt, keywords, ...agent }) => ({
      ...agent, status: "configured", operational: false
    })),
    aiConfigured: Boolean(openai),
    simulationAvailable: true,
    missions,
    totalMissions,
    note: "Le mode simulation fonctionne sans crédit IA et ne déclenche aucune action externe."
  });
}

export async function POST(request: Request) {
  const session = await getInternalAdminSession();
  if (!session) return NextResponse.json({ error: "Accès réservé à l'équipe de direction NLAcademy." }, { status: 403 });

  const limitKey = `internal-team:${session.userId}`;
  const { rateLimit } = await import("@/lib/security/rate-limit");
  const limit = rateLimit(limitKey, 20, 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Trop de missions. Réessayez dans une minute." }, { status: 429 });

  let body: { agentId?: unknown; task?: unknown; mode?: unknown };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const task = typeof body.task === "string" ? body.task.trim() : "";
  if (!task || task.length > 6000) {
    return NextResponse.json({ error: "La mission est obligatoire et limitée à 6 000 caractères." }, { status: 400 });
  }

  const requestedId = typeof body.agentId === "string" ? body.agentId : "director";
  const selected = requestedId === "director" ? routeToSpecialist(task) : findInternalAgent(requestedId);
  if (!selected) return NextResponse.json({ error: "Agent inconnu." }, { status: 404 });

  const mode = body.mode === "LIVE" ? "LIVE" : body.mode === "COORDINATED_SIMULATION" ? "COORDINATED_SIMULATION" : "SIMULATION";
  const mission = await prisma.internalMission.create({
    data: {
      requestedAgentId: requestedId,
      assignedAgentId: selected.id,
      assignedAgentName: selected.name,
      department: selected.department,
      task,
      status: "PENDING",
      executionMode: mode,
      createdByUserId: session.userId,
      requiresHumanApproval: true
    },
    select: { id: true }
  });

  if (mode === "COORDINATED_SIMULATION") {
    const plan = requestedId === "director"
      ? buildCoordinationPlan(task)
      : [{ agent: selected, reason: "Agent explicitement choisi par le responsable" }];
    const stepResults: Array<{ id: string; agentId: string; agentName: string; department: string; position: number; reason: string; status: string; output: string }> = [];
    let sharedContext = "MISSION INITIALE : " + task;

    try {
      for (let index = 0; index < plan.length; index++) {
        const item = plan[index];
        if (!item) continue;
        const step = await prisma.internalMissionStep.create({
          data: {
            missionId: mission.id, agentId: item.agent.id,
            agentName: item.agent.name, department: item.agent.department,
            position: index + 1, status: "RUNNING",
            inputContext: sharedContext, executionMode: "SIMULATION",
            startedAt: new Date()
          }
        });
        const output = [
          "ÉTAPE " + (index + 1) + " — " + item.agent.name,
          "Rôle : " + item.agent.department,
          "Contribution attendue : " + item.agent.mission,
          "Motif de sélection : " + item.reason,
          "",
          buildSimulationAnswer(item.agent, task),
          "",
          "Transmission au prochain spécialiste : points à vérifier, recommandations proposées et limites signalées."
        ].join("\n");
        await prisma.internalMissionStep.update({
          where: { id: step.id },
          data: { output, status: "COMPLETED", completedAt: new Date() }
        });
        stepResults.push({
          id: step.id, agentId: item.agent.id, agentName: item.agent.name,
          department: item.agent.department, position: index + 1,
          reason: item.reason, status: "COMPLETED", output
        });
        sharedContext += "\n\nCONTRIBUTION DE " + item.agent.name + " :\n" + output;
      }

      const finalAnswer = [
        "COORDINATION MULTI-AGENTS — MODE SIMULATION",
        "Cette orchestration est une démonstration locale séquentielle. Les contributions sont des modèles de travail déterministes, pas des analyses générées par des IA autonomes.",
        "",
        "Mission : " + task,
        "Spécialistes mobilisés : " + stepResults.length,
        ...stepResults.map((step) => step.position + ". " + step.agentName + " — " + step.department + " (" + step.reason + ")"),
        "",
        "SYNTHÈSE DE COORDINATION",
        "Les spécialistes ont été exécutés l'un après l'autre. Chaque étape reçoit le contexte de la mission et les contributions précédentes. Les sorties détaillées sont conservées dans le dossier de mission.",
        "",
        "PROCHAINES ACTIONS",
        "1. Examiner les contributions et vérifier les informations factuelles.",
        "2. Confirmer les hypothèses, chiffres, tarifs et dépendances avec les responsables.",
        "3. Faire approuver toute action externe avant exécution.",
        "",
        "Limite : la vraie collaboration par raisonnement IA entre spécialistes sera activée en mode LIVE après rétablissement des crédits OpenAI."
      ].join("\n");

      await prisma.internalMission.update({
        where: { id: mission.id },
        data: { answer: finalAnswer, status: "COMPLETED", executionMode: "COORDINATED_SIMULATION", errorMessage: null }
      });
      return NextResponse.json({
        success: true, missionId: mission.id, mode: "COORDINATED_SIMULATION",
        requestedAgent: requestedId,
        assignedAgent: { id: "director", name: "Directeur IA", department: "Direction" },
        answer: finalAnswer, steps: stepResults, requiresHumanApproval: true, usage: null
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erreur inconnue";
      await prisma.internalMission.update({
        where: { id: mission.id },
        data: { status: "FAILED", errorMessage: message.slice(0, 2000) }
      });
      return NextResponse.json({ error: "La coordination a échoué. Les étapes déjà exécutées sont conservées.", missionId: mission.id }, { status: 500 });
    }
  }

  if (mode === "SIMULATION") {
    const answer = buildSimulationAnswer(selected, task);
    await prisma.internalMission.update({
      where: { id: mission.id },
      data: { answer, status: "COMPLETED", errorMessage: null }
    });
    return NextResponse.json({
      success: true, missionId: mission.id, mode: "SIMULATION",
      requestedAgent: requestedId,
      assignedAgent: { id: selected.id, name: selected.name, department: selected.department },
      answer, requiresHumanApproval: true, usage: null
    });
  }

  if (!openai) {
    await prisma.internalMission.update({
      where: { id: mission.id },
      data: { status: "FAILED", errorMessage: "OPENAI_API_KEY non configurée." }
    });
    return NextResponse.json({ error: "La mission est enregistrée, mais OPENAI_API_KEY n'est pas configurée.", missionId: mission.id }, { status: 503 });
  }

  const directorContext = requestedId === "director"
    ? "Tu as été sollicité via le Directeur IA. Tu es le spécialiste désigné pour traiter la mission. Commence par préciser le pôle auquel tu appartiens et livre une réponse exploitable."
    : "";

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0.3,
      max_tokens: 1400,
      messages: [
        { role: "system", content: `${selected.systemPrompt}\n\nCONTEXTE ENTREPRISE : NLAcademy est l'entreprise mère. Ses activités comprennent NLAcademy Learn, NL-Agent, AfriPay, NL Garba Chic et les masterclasses.\n\nRÈGLES : N'invente pas les faits. Distingue clairement les informations connues, les hypothèses et les recommandations. N'affirme jamais qu'une action externe a été réalisée. Toute publication, dépense, transaction, modification de production ou action irréversible exige validation humaine. ${directorContext}` },
        { role: "user", content: task }
      ]
    });
    const answer = completion.choices[0]?.message?.content?.trim() || "Aucune réponse générée.";
    await prisma.internalMission.update({
      where: { id: mission.id },
      data: { answer, status: "COMPLETED", errorMessage: null }
    });
    return NextResponse.json({
      success: true, missionId: mission.id, mode: "LIVE",
      requestedAgent: requestedId,
      assignedAgent: { id: selected.id, name: selected.name, department: selected.department },
      answer, requiresHumanApproval: true,
      usage: completion.usage ? { inputTokens: completion.usage.prompt_tokens, outputTokens: completion.usage.completion_tokens } : null
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    console.error("Internal team execution failed:", error);
    const isCreditsError = message.includes("no credits") || message.includes("insufficient_quota") || message.includes("429");
    if (isCreditsError) {
      const answer = buildSimulationAnswer(selected, task);
      await prisma.internalMission.update({
        where: { id: mission.id },
        data: { answer, status: "COMPLETED", executionMode: "SIMULATION", errorMessage: "Bascule automatique en simulation : crédits OpenAI indisponibles." }
      });
      return NextResponse.json({
        success: true, missionId: mission.id, mode: "SIMULATION",
        fallback: true,
        requestedAgent: requestedId,
        assignedAgent: { id: selected.id, name: selected.name, department: selected.department },
        answer, requiresHumanApproval: true, usage: null,
        notice: "Crédits OpenAI indisponibles : résultat de démonstration généré localement."
      });
    }
    await prisma.internalMission.update({
      where: { id: mission.id },
      data: { status: "FAILED", errorMessage: message.slice(0, 2000) }
    });
    return NextResponse.json({
      error: "La mission est enregistrée, mais son exécution a échoué. Consultez l'historique et réessayez.",
      missionId: mission.id
    }, { status: 502 });
  }
}
