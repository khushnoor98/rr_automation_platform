// RRSideRail.tsx
// Right-hand rail for an open RR: the full chat history, the files shared on it and the end-to-end flow, always one click away.

import { useState } from "react";
import { ChevronRight, ChevronLeft } from "@carbon/icons-react";
import { RRChatPanel } from "./RRChatPanel";
import { RRFlowTimeline } from "./RRFlowTimeline";
import { RRFilesPanel } from "./RRFilesPanel";
import { useAttachments } from "../../../hooks/useAttachments";
import { font, fontSemi } from "../../styles/tokens";

type Tab = "chat" | "files" | "flow";

export function RRSideRail({ rrId, asStage }: { rrId: string; asStage?: string }) {
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<Tab>("chat");
  const { data: files = [] } = useAttachments(rrId);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Show chat and flow"
        className="shrink-0 w-8 border-l border-neutral-800 bg-neutral-950 text-neutral-500 hover:text-neutral-200 flex items-center justify-center"
      >
        <ChevronLeft size={16} />
      </button>
    );
  }

  return (
    <aside className="shrink-0 w-[340px] border-l border-neutral-800 bg-neutral-950 flex flex-col overflow-hidden">
      <div className="shrink-0 flex items-center gap-1 px-3 py-2 border-b border-neutral-800">
        {(["chat", "files", "flow"] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3 py-1.5 rounded-lg text-[12px] transition-colors ${tab === t ? `bg-neutral-800 text-neutral-50 ${fontSemi}` : `text-neutral-500 hover:text-neutral-300 ${font}`}`}
          >
            {t === "chat" ? "Chat" : t === "files" ? `Files${files.length ? ` (${files.length})` : ""}` : "Flow"}
          </button>
        ))}
        <button type="button" onClick={() => setOpen(false)} title="Hide" className="ml-auto text-neutral-500 hover:text-neutral-200">
          <ChevronRight size={16} />
        </button>
      </div>
      {tab === "chat" ? <RRChatPanel rrId={rrId} asStage={asStage} /> : tab === "files" ? <RRFilesPanel rrId={rrId} /> : <div className="flex-1 overflow-y-auto"><RRFlowTimeline rrId={rrId} /></div>}
    </aside>
  );
}
