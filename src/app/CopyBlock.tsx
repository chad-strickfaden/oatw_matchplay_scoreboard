"use client";

import { useState } from "react";

/** Text to paste into the Discourse thread, with a button that copies it. */
export function CopyBlock({ text, label = "Want it on the board? Paste this into the Discourse thread:" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="copyblock">
      <p className="meta">{label}</p>
      <textarea readOnly value={text} rows={Math.min(10, text.split("\n").length + 2)} onFocus={(e) => e.currentTarget.select()} aria-label="Text for the Discourse thread" />
      <button
        type="button"
        className="button ghost"
        onClick={async (e) => {
          const box = e.currentTarget.previousElementSibling as HTMLTextAreaElement;
          try {
            await navigator.clipboard.writeText(text);
          } catch {
            box.select();
            document.execCommand("copy");
          }
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
