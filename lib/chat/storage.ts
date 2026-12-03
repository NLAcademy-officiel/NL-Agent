/** Types et stockage local (navigateur) des conversations et des projets. */

export type Attachment = {
  id: string;
  kind: "image" | "text";
  name: string;
  /** Image réduite (data URL). Non conservée après rechargement. */
  dataUrl?: string;
  /** Contenu d'un fichier texte (tronqué). */
  text?: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Réponse du mode simplifié (OpenAI indisponible). */
  simplified?: boolean;
  /** Avis de l'utilisateur sur la réponse (👍 / 👎), conservé sur l'appareil. */
  feedback?: "up" | "down";
  attachments?: Attachment[];
};

export type Conversation = {
  id: string;
  title: string;
  projectId?: string;
  messages: ChatMessage[];
  updatedAt: number;
};

export type Project = {
  id: string;
  name: string;
  instructions: string;
  createdAt: number;
};

const CONVERSATIONS_KEY = "nl_agent_chats_v2";
const PROJECTS_KEY = "nl_agent_projects_v1";
const LEGACY_KEY = "nl_agent_public_chat_v1";

const MAX_CONVERSATIONS = 30;
const MAX_MESSAGES = 40;

export function newId(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* stockage plein ou indisponible : on garde la version en mémoire */
  }
}

function cleanMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter(
      (m): m is ChatMessage =>
        !!m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        typeof m.id === "string"
    )
    .map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      simplified: m.simplified,
      feedback: m.feedback === "up" || m.feedback === "down" ? m.feedback : undefined,
      attachments: Array.isArray(m.attachments)
        ? m.attachments
            .filter((a) => a && typeof a.name === "string")
            .map((a) => ({
              id: a.id,
              kind: a.kind,
              name: a.name,
              text: typeof a.text === "string" ? a.text : undefined,
            }))
        : undefined,
    }));
}

export function loadConversations(): Conversation[] {
  const stored = read<Conversation[]>(CONVERSATIONS_KEY);

  if (Array.isArray(stored)) {
    return stored
      .filter((c) => c && typeof c.id === "string" && Array.isArray(c.messages))
      .map((c) => ({
        id: c.id,
        title: typeof c.title === "string" && c.title ? c.title : "Nouvelle conversation",
        projectId: c.projectId,
        messages: cleanMessages(c.messages),
        updatedAt: typeof c.updatedAt === "number" ? c.updatedAt : 0,
      }))
      .filter((c) => c.messages.length > 0)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  // Reprise de l'ancienne conversation unique, si elle existe.
  const legacy = cleanMessages(read<unknown>(LEGACY_KEY)).filter((m) => m.content);

  if (legacy.length > 0) {
    const first = legacy.find((m) => m.role === "user")?.content ?? "Conversation";

    return [
      {
        id: newId("c"),
        title: first.slice(0, 48),
        messages: legacy,
        updatedAt: Date.now(),
      },
    ];
  }

  return [];
}

export function saveConversations(conversations: Conversation[]) {
  const trimmed = conversations
    .filter((c) => c.messages.some((m) => m.content))
    .slice(0, MAX_CONVERSATIONS)
    .map((c) => ({
      ...c,
      messages: c.messages
        .slice(-MAX_MESSAGES)
        // Les photos ne sont pas conservées (trop lourdes pour le navigateur).
        .map((m) => ({
          ...m,
          attachments: m.attachments?.map(({ dataUrl: _dataUrl, ...rest }) => rest),
        })),
    }));

  write(CONVERSATIONS_KEY, trimmed);

  try {
    window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* ignoré */
  }
}

export function loadProjects(): Project[] {
  const stored = read<Project[]>(PROJECTS_KEY);

  return Array.isArray(stored)
    ? stored.filter((p) => p && typeof p.id === "string" && typeof p.name === "string")
    : [];
}

export function saveProjects(projects: Project[]) {
  write(PROJECTS_KEY, projects);
}
