// FieldFlagButton.tsx
// Small red-dot button placed next to a field label in reviewer mode.
// When clicked, opens an inline popover for the reviewer to comment on why
// the field is incorrect. State (flags) is owned by the parent form page.

import { useState, useEffect, useRef } from "react";
import { WarningFilled } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";

interface FieldFlagButtonProps {
  fieldKey: string;
  flags: Record<string, string>;
  onFlag: (key: string, comment: string) => void;
}

export function FieldFlagButton({ fieldKey, flags, onFlag }: FieldFlagButtonProps) {
  const existingComment = flags[fieldKey] ?? "";
  const isFlagged = existingComment !== "";

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(existingComment);
  const popoverRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Sync draft when external flags change (e.g. parent resets)
  useEffect(() => {
    setDraft(flags[fieldKey] ?? "");
  }, [flags, fieldKey]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (
        popoverRef.current && !popoverRef.current.contains(e.target as Node) &&
        buttonRef.current && !buttonRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  function handleSave() {
    onFlag(fieldKey, draft.trim());
    setOpen(false);
  }

  function handleRemove() {
    onFlag(fieldKey, "");
    setDraft("");
    setOpen(false);
  }

  return (
    <span className="relative inline-flex items-center ml-1.5 align-middle">
      <button
        ref={buttonRef}
        type="button"
        title={isFlagged ? `Flagged: ${existingComment}` : "Flag this field as incorrect"}
        onClick={() => { setDraft(flags[fieldKey] ?? ""); setOpen((v) => !v); }}
        className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full transition-all hover:scale-110 focus:outline-none"
        style={{
          backgroundColor: isFlagged ? "#ef4444" : "transparent",
          border: isFlagged ? "none" : "1.5px solid rgba(255,255,255,0.35)",
        }}
      >
        {isFlagged && <WarningFilled size={8} className="text-white" />}
      </button>

      {open && (
        <div
          ref={popoverRef}
          className="absolute z-50 left-0 top-5 w-56 bg-neutral-900 border border-neutral-700 rounded-xl shadow-2xl shadow-black/60 p-3"
        >
          <p className={`text-[11px] text-neutral-300 mb-2 ${fontSemi}`}>
            {isFlagged ? "Edit flag comment" : "Why is this field incorrect?"}
          </p>
          <textarea
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Describe the issue..."
            className={`w-full resize-none bg-neutral-800 border border-neutral-700 rounded-lg px-2.5 py-2 text-[12px] text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-red-700/60 transition-colors ${font}`}
          />
          <div className="flex items-center gap-2 mt-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={!draft.trim()}
              className={`flex-1 px-2.5 py-1.5 rounded-lg text-[11px] transition-colors ${fontSemi} ${
                draft.trim()
                  ? "bg-red-600 hover:bg-red-500 text-white"
                  : "bg-neutral-800 text-neutral-600 cursor-not-allowed"
              }`}
            >
              {isFlagged ? "Update" : "Flag"}
            </button>
            {isFlagged && (
              <button
                type="button"
                onClick={handleRemove}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-400 transition-colors ${font}`}
              >
                Remove
              </button>
            )}
          </div>
          {/* Small triangle pointer */}
          <div
            className="absolute -top-1.5 left-2 w-3 h-3 rotate-45 bg-neutral-900 border-l border-t border-neutral-700"
          />
        </div>
      )}
    </span>
  );
}
