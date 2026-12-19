/**
 * Analyse Markdown minimale pour les réponses du chat (logique pure, testable).
 * Blocs : titres, tableaux, listes à puces / numérotées, code, paragraphes.
 */

export type Block =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "table"; header: string[]; rows: string[][] }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "code"; lang: string; code: string }
  | { type: "p"; text: string };

export type Tone = "success" | "danger" | "warning" | null;

const SUCCESS = /^(✅|✔️?|☑️?|🟢)/u;
const DANGER = /^(❌|✖️?|⛔|🚫|🔴)/u;
const WARNING = /^(⚠️?|🟠|🟡)/u;

/** Couleur d'un texte selon son symbole de début (✅ vert, ❌ rouge, ⚠️ orange). */
export function toneOf(text: string): Tone {
  const t = text.trimStart();
  if (SUCCESS.test(t)) return "success";
  if (DANGER.test(t)) return "danger";
  if (WARNING.test(t)) return "warning";
  return null;
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isSeparator(line: string) {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line) && line.includes("-");
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";

    if (!line.trim()) {
      i++;
      continue;
    }

    // Code
    const fence = line.match(/^\s*```(\w*)/);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i] ?? "")) {
        code.push(lines[i] ?? "");
        i++;
      }
      i++;
      blocks.push({ type: "code", lang: fence[1] ?? "", code: code.join("\n") });
      continue;
    }

    // Titre
    const heading = line.match(/^\s{0,3}(#{1,3})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const level = Math.min(3, heading[1]?.length ?? 1) as 1 | 2 | 3;
      blocks.push({ type: "heading", level, text: heading[2] ?? "" });
      i++;
      continue;
    }

    // Tableau : ligne d'en-tête suivie d'une ligne de séparation
    const next = lines[i + 1];
    if (line.includes("|") && next !== undefined && isSeparator(next)) {
      const header = splitRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && (lines[i] ?? "").includes("|") && (lines[i] ?? "").trim()) {
        const cells = splitRow(lines[i] ?? "");
        while (cells.length < header.length) cells.push("");
        rows.push(cells.slice(0, header.length));
        i++;
      }
      blocks.push({ type: "table", header, rows });
      continue;
    }

    // Listes
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^\s*[-*•]\s+/, ""));
        i++;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^\s*\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    // Paragraphe : jusqu'à la prochaine ligne vide ou structure
    const para: string[] = [];
    while (i < lines.length) {
      const current = lines[i] ?? "";
      if (!current.trim() || /^\s*```/.test(current) || /^\s{0,3}#{1,3}\s+/.test(current)) break;
      if (/^\s*[-*•]\s+/.test(current) || /^\s*\d+[.)]\s+/.test(current)) break;
      if (current.includes("|") && lines[i + 1] !== undefined && isSeparator(lines[i + 1] ?? "")) break;
      para.push(current);
      i++;
    }
    blocks.push({ type: "p", text: para.join("\n") });
  }

  return blocks;
}

/** Texte lisible à voix haute : sans symboles, tableaux ni mise en forme. */
export function speechText(source: string): string {
  return parseMarkdown(source)
    .map((block) => {
      switch (block.type) {
        case "heading":
          return `${block.text}.`;
        case "table":
          return block.rows.map((row) => row.join(", ")).join(". ") + ".";
        case "ul":
        case "ol":
          return block.items.join(". ") + ".";
        case "code":
          return "";
        default:
          return block.text;
      }
    })
    .join(" ")
    .replace(/\*\*|__|`/g, "")
    .replace(/https?:\/\/\S+/g, "lien")
    .replace(/[✅✔☑❌✖⛔🚫⚠🟢🔴🟠🟡]\uFE0F?/gu, "")
    .replace(/[#|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
