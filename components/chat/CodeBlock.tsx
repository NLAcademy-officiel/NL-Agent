"use client";

import { useState } from "react";

import { IconCheck } from "@/components/chat/icons";

export function CodeBlock({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* presse-papiers indisponible */
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b101a]">
      <div className="flex items-center justify-between border-b border-white/5 px-4 py-2">
        <span className="text-xs text-white/40">{label ?? "Code"}</span>
        <button
          type="button"
          onClick={copy}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-white/60 transition hover:bg-white/5 hover:text-white"
        >
          {copied ? (
            <>
              <IconCheck className="h-3.5 w-3.5" /> Copié
            </>
          ) : (
            "Copier"
          )}
        </button>
      </div>
      <pre className="overflow-x-auto px-4 py-3 text-[13px] leading-6 text-white/80">
        <code>{code}</code>
      </pre>
    </div>
  );
}
