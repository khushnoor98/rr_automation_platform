// RRChatPanel.tsx
// The RR's whole conversation — every message from every review stage and from the developer — in one
// thread that stays open beside the work, rather than only on the approval screen after submitting.

import { useEffect, useRef, useState } from "react";
import { Send, Attachment } from "@carbon/icons-react";
import { useChatMessages, useSendMessage } from "../../../hooks/useApprovals";
import { useRR } from "../../../hooks/useRRs";
import { useUploadAttachment, newSharedKey, ACCEPTED_EXTENSIONS } from "../../../hooks/useAttachments";
import { font } from "../../styles/tokens";
import { formatStamp } from "../../../lib/helpers";

const TEAM: Record<string, string> = { "rr-team": "RR Team", privacy: "Privacy", tops: "TOPs" };

/** `asStage` is set for a reviewer (they speak for their stage); a developer leaves it out. */
export function RRChatPanel({ rrId, asStage }: { rrId: string; asStage?: string }) {
  const { data: messages = [] } = useChatMessages(rrId);
  const { data: rr } = useRR(rrId);
  const send = useSendMessage();
  const [draft, setDraft] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const upload = useUploadAttachment(rrId);
  const picker = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [messages.length]);

  const stageId = asStage ?? rr?.stages.find((s) => s.status === "reviewing" || s.status === "revise")?.stage_id ?? "rr-team";

  function submit() {
    const text = draft.trim();
    if (!text) return;
    send.mutate({ rrId, stageId, fromRole: asStage ? "team" : "you", text });
    setDraft("");
  }

  // The file is saved against the RR (database), then a message in the thread says it was shared.
  function share(file?: File) {
    if (!file) return;
    setFileError(null);
    upload.mutate({ fieldKey: newSharedKey(), file }, {
      onSuccess: (att) => send.mutate({ rrId, stageId, fromRole: asStage ? "team" : "you", text: `📎 Shared a document: ${att.file_name} (open it under Files)` }),
      onError: (e) => setFileError((e as Error).message),
    });
  }

  const mine = (from: string) => (asStage ? from === "team" : from === "you");

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 flex flex-col gap-3">
        {messages.length === 0 && <p className={`text-neutral-600 text-[12px] ${font}`}>No messages yet.</p>}
        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col gap-0.5 ${mine(m.from) ? "items-end" : "items-start"}`}>
            <div className={`max-w-[85%] px-3 py-2 rounded-2xl text-[12px] leading-relaxed ${font} ${
              mine(m.from) ? "bg-blue-600 text-white rounded-br-sm" : "bg-neutral-800 border border-neutral-700/50 text-neutral-200 rounded-bl-sm"
            }`}>
              {!mine(m.from) && <span className="block text-[10px] text-neutral-500 mb-0.5">{m.from === "team" ? (TEAM[m.stageId] ?? m.stageId) : "Developer"}</span>}
              {m.text}
            </div>
            <span className={`text-[10px] text-neutral-700 ${font}`}>{formatStamp(m.timestamp) || m.timestamp}</span>
          </div>
        ))}
        <div ref={bottom} />
      </div>
      {fileError && <p className={`shrink-0 px-4 pb-1 text-[11px] text-red-400 ${font}`}>{fileError}</p>}
      <div className="shrink-0 border-t border-neutral-800 px-3 py-3 flex items-end gap-2">
        <input ref={picker} type="file" accept={ACCEPTED_EXTENSIONS.map((e) => `.${e}`).join(",")} className="hidden" onChange={(e) => { share(e.target.files?.[0]); e.target.value = ""; }} />
        <button
          type="button"
          onClick={() => picker.current?.click()}
          disabled={upload.isPending}
          title="Share a document with this RR"
          className="w-9 h-9 rounded-xl flex items-center justify-center bg-neutral-800 text-neutral-400 hover:text-neutral-100 disabled:opacity-40"
        >
          <Attachment size={14} />
        </button>
        <textarea
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
          placeholder="Write a message… (Enter to send)"
          className={`flex-1 resize-none bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-[12px] text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 ${font}`}
        />
        <button
          type="button"
          onClick={submit}
          disabled={!draft.trim() || send.isPending}
          className={`w-9 h-9 rounded-xl flex items-center justify-center ${draft.trim() ? "bg-blue-600 hover:bg-blue-500 text-white" : "bg-neutral-800 text-neutral-600 cursor-not-allowed"}`}
        >
          <Send size={14} />
        </button>
      </div>
    </div>
  );
}
