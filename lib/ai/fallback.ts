/**
 * Réponses de secours : utilisées quand OpenAI n'est pas disponible
 * (clé absente, quota épuisé, panne). La conversation continue au lieu
 * d'afficher une erreur.
 *
 * - Sans base de connaissances : réponses générales sur NL Agent.
 * - Avec une base de connaissances (agent d'un client) : renvoie l'entrée
 *   la plus proche de la question.
 */

export type FallbackKnowledge = { title: string; content: string }[];

type FallbackOptions = {
  /** Nom de l'agent d'un client. Absent pour l'assistant public NL Agent. */
  agentName?: string;
  knowledge?: FallbackKnowledge;
};

const STOPWORDS = new Set([
  "les", "des", "une", "est", "que", "qui", "quoi", "pour", "avec", "dans", "sur",
  "pas", "vous", "nous", "mon", "mes", "ton", "tes", "son", "ses", "cette", "ces",
  "quel", "quelle", "quels", "quelles", "comment", "combien", "peut", "faire",
  "the", "and", "for", "you", "your", "are", "what", "how", "can", "with", "this",
  "that", "have", "does", "from", "about", "please", "svp", "merci",
]);

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isEnglish(text: string) {
  return /\b(hello|hi|hey|what|how|price|prices|pricing|help|thanks|thank|please|can you|do you|where|who)\b/.test(
    text
  );
}

function has(text: string, words: string[]) {
  return words.some((w) => new RegExp(`\\b${w}\\b`).test(text));
}

function pickFromKnowledge(text: string, knowledge: FallbackKnowledge) {
  const words = text
    .split(" ")
    .filter((w) => w.length > 3 && !STOPWORDS.has(w));

  if (words.length === 0) return null;

  let best: { score: number; entry: FallbackKnowledge[number] } | null = null;

  for (const entry of knowledge) {
    const title = normalize(entry.title);
    const content = normalize(entry.content);
    let score = 0;

    for (const word of words) {
      const stem = word.length > 5 ? word.slice(0, 5) : word;

      if (title.includes(stem)) score += 3;
      if (content.includes(stem)) score += 1;
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { score, entry };
    }
  }

  return best?.entry ?? null;
}

function truncate(text: string, max = 700) {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastBreak = Math.max(cut.lastIndexOf("\n"), cut.lastIndexOf(". "));
  return `${cut.slice(0, lastBreak > 200 ? lastBreak + 1 : max).trim()}…`;
}

/* ------------------------------------------------------------------ */
/* Assistant public NL Agent                                          */
/* ------------------------------------------------------------------ */

function publicReply(text: string, english: boolean) {
  if (has(text, ["tarif", "tarifs", "prix", "abonnement", "combien", "price", "prices", "pricing", "cost", "plan", "plans"])) {
    return english
      ? "NL Agent starts with a free trial, then paid plans unlock more features. You can see the current plans in your dashboard under “Abonnement” after creating a free account."
      : "NL Agent démarre avec un essai gratuit, puis des abonnements débloquent plus de fonctionnalités. Vous verrez les offres actuelles dans votre espace, rubrique « Abonnement », après la création d'un compte gratuit.";
  }

  if (has(text, ["essai", "gratuit", "gratuitement", "free", "trial"])) {
    return english
      ? "Yes, you can try NL Agent for free: create an account, then start the free trial from your dashboard."
      : "Oui, vous pouvez essayer NL Agent gratuitement : créez un compte, puis activez l'essai gratuit depuis votre espace.";
  }

  if (has(text, ["creer", "cree", "commencer", "demarrer", "inscription", "inscrire", "compte", "start", "create", "register", "signup", "account"])) {
    return english
      ? "To get started: 1) create a free account, 2) describe your business and your agent, 3) add your offers and FAQ to its knowledge base, 4) add the chat widget to your website. It takes a few minutes."
      : "Pour commencer : 1) créez un compte gratuit, 2) décrivez votre activité et votre agent, 3) ajoutez vos offres et vos questions fréquentes dans sa base de connaissances, 4) installez le widget de chat sur votre site. Cela prend quelques minutes.";
  }

  if (has(text, ["widget", "site", "integrer", "integration", "installer", "website", "embed", "install"])) {
    return english
      ? "The chat widget is added to your website with a single script line, available in your dashboard. Your agent then answers visitors 24/7 and collects leads."
      : "Le widget de chat s'ajoute à votre site avec une seule ligne de script, disponible dans votre espace. Votre agent répond ensuite aux visiteurs 24h/24 et collecte les prospects.";
  }

  if (has(text, ["whatsapp", "canal", "canaux", "channel", "channels"])) {
    return english
      ? "Today your agent works on your website through the chat widget. Other channels such as WhatsApp are planned."
      : "Aujourd'hui, votre agent fonctionne sur votre site grâce au widget de chat. D'autres canaux, comme WhatsApp, sont prévus.";
  }

  if (has(text, ["prospect", "prospects", "lead", "leads", "client", "clients", "vente", "ventes", "sales"])) {
    return english
      ? "NL Agent welcomes your visitors, answers their questions, qualifies them and stores each prospect with its conversation, so you can follow up."
      : "NL Agent accueille vos visiteurs, répond à leurs questions, les qualifie et enregistre chaque prospect avec sa conversation, pour que vous puissiez le relancer.";
  }

  if (has(text, ["mot de passe", "password", "connexion", "connecter", "login"])) {
    return english
      ? "You can log in or reset your password with “Forgot password?” on the login page."
      : "Vous pouvez vous connecter ou réinitialiser votre mot de passe avec « Mot de passe oublié ? » sur la page de connexion.";
  }

  if (has(text, ["humain", "conseiller", "contact", "contacter", "support", "assistance", "human", "agent humain"])) {
    return english
      ? "For personal help, contact the NLAcademy team at support@nlacademyci.site."
      : "Pour une aide personnalisée, contactez l'équipe NLAcademy à support@nlacademyci.site.";
  }

  if (has(text, ["nl agent", "nlagent", "qui es tu", "qui etes vous", "c est quoi", "presente", "presentation", "what is", "who are you", "fonctionne", "marche", "how does"])) {
    return english
      ? "NL Agent lets a business create an AI sales agent: it answers prospects, presents your offers, qualifies leads and gives you conversation and sales statistics."
      : "NL Agent permet à une entreprise de créer un agent commercial IA : il répond aux prospects, présente vos offres, qualifie les contacts et vous donne des statistiques sur les conversations et les ventes.";
  }

  if (has(text, ["bonjour", "salut", "bonsoir", "coucou", "hello", "hi", "hey"])) {
    return english
      ? "Hello! I'm the NL Agent assistant. I can explain how NL Agent works, how to create your AI sales agent, or help you write a message. What would you like to do?"
      : "Bonjour ! Je suis l'assistant NL Agent. Je peux vous expliquer comment fonctionne NL Agent, comment créer votre agent commercial IA ou vous aider à rédiger un message. Que souhaitez-vous faire ?";
  }

  if (has(text, ["merci", "thanks", "thank"])) {
    return english
      ? "You're welcome! Let me know if you need anything else."
      : "Avec plaisir ! N'hésitez pas si vous avez d'autres questions.";
  }

  return english
    ? "I'm running in simplified mode right now, so my answers are limited. I can still tell you what NL Agent does, how to get started, the free trial or how to reach the team. What would you like to know?"
    : "Je fonctionne actuellement en mode simplifié, mes réponses sont donc limitées. Je peux quand même vous dire ce que fait NL Agent, comment démarrer, l'essai gratuit ou comment joindre l'équipe. Que souhaitez-vous savoir ?";
}

/* ------------------------------------------------------------------ */
/* Agent d'un client                                                  */
/* ------------------------------------------------------------------ */

function agentReply(text: string, english: boolean, options: FallbackOptions) {
  const name = options.agentName || "l'assistant";

  const match = options.knowledge?.length ? pickFromKnowledge(text, options.knowledge) : null;

  if (match) {
    return english
      ? `Here is what I can tell you about “${match.title}”:\n\n${truncate(match.content)}`
      : `Voici ce que je peux vous dire sur « ${match.title} » :\n\n${truncate(match.content)}`;
  }

  if (has(text, ["bonjour", "salut", "bonsoir", "coucou", "hello", "hi", "hey"])) {
    return english
      ? `Hello! I'm ${name}. How can I help you?`
      : `Bonjour ! Je suis ${name}. Comment puis-je vous aider ?`;
  }

  if (has(text, ["merci", "thanks", "thank"])) {
    return english ? "You're welcome!" : "Avec plaisir !";
  }

  return english
    ? "Thank you for your message. I can't give you a precise answer right now. Please leave your name and contact details, and the team will get back to you shortly."
    : "Merci pour votre message. Je ne peux pas vous donner de réponse précise pour le moment. Laissez votre nom et vos coordonnées, l'équipe reviendra vers vous rapidement.";
}

export function fallbackReply(message: string, options: FallbackOptions = {}) {
  const text = normalize(message);
  const english = isEnglish(text) && !/[àâçéèêëîïôûùüœ]/i.test(message);

  return options.agentName || options.knowledge
    ? agentReply(text, english, options)
    : publicReply(text, english);
}
