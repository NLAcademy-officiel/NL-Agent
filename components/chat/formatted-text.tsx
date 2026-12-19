import type { ReactNode } from "react";

import { CodeBlock } from "@/components/chat/CodeBlock";
import { parseMarkdown, toneOf, type Tone } from "@/lib/chat/markdown";

const TONE_CLASS: Record<Exclude<Tone, null>, string> = {
  success: "text-emerald-400",
  danger: "text-red-400",
  warning: "text-amber-300",
};

function toneClass(text: string) {
  const tone = toneOf(text);
  return tone ? TONE_CLASS[tone] : "";
}

/** Gras (**), code (`) et texte courant. */
function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={index} className="font-bold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={index} className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.85em]">
          {part.slice(1, -1)}
        </code>
      );
    }

    return <span key={index}>{part}</span>;
  });
}

const HEADING_CLASS = {
  1: "text-[1.45em] font-bold leading-snug text-white",
  2: "text-[1.25em] font-bold leading-snug text-white",
  3: "text-[1.1em] font-bold text-white",
} as const;

/** Rendu des réponses : titres en gras, tableaux, listes, code, vert (✅) / rouge (❌) / orange (⚠️). */
export function FormattedText({ content }: { content: string }) {
  const blocks = parseMarkdown(content);

  return (
    <div className="space-y-3">
      {blocks.map((block, index) => {
        switch (block.type) {
          case "heading":
            return (
              <p key={index} role="heading" aria-level={block.level} className={`${HEADING_CLASS[block.level]} pt-1`}>
                {renderInline(block.text)}
              </p>
            );

          case "table":
            return (
              <div key={index} className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full border-collapse text-left text-[0.88em] leading-6">
                  <thead className="bg-white/[0.06]">
                    <tr>
                      {block.header.map((cell, i) => (
                        <th key={i} className="whitespace-nowrap border-b border-white/10 px-3 py-2 font-bold text-white">
                          {renderInline(cell)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, r) => (
                      <tr key={r} className={r % 2 ? "bg-white/[0.02]" : ""}>
                        {row.map((cell, c) => (
                          <td key={c} className={`border-t border-white/5 px-3 py-2 align-top ${toneClass(cell)}`}>
                            {renderInline(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case "ul":
            return (
              <ul key={index} className="list-disc space-y-1 pl-5">
                {block.items.map((item, i) => (
                  <li key={i} className={toneClass(item)}>
                    {renderInline(item)}
                  </li>
                ))}
              </ul>
            );

          case "ol":
            return (
              <ol key={index} className="list-decimal space-y-1 pl-5">
                {block.items.map((item, i) => (
                  <li key={i} className={toneClass(item)}>
                    {renderInline(item)}
                  </li>
                ))}
              </ol>
            );

          case "code":
            return <CodeBlock key={index} code={block.code} label={block.lang || "Code"} />;

          default:
            return (
              <div key={index} className="space-y-1">
                {block.text.split("\n").map((line, i) => (
                  <p key={i} className={`whitespace-pre-wrap ${toneClass(line)}`}>
                    {renderInline(line)}
                  </p>
                ))}
              </div>
            );
        }
      })}
    </div>
  );
}
