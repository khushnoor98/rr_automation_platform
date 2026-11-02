// RRFilesPanel.tsx
// Every file saved against an RR, in one list anyone who can open the RR can read: the documents people shared
// in the chat first, then the files attached to fields of the RR Document. The bytes live in the database
// (server/routes/attachments.ts), so a reviewer further down the line sees the same files the developer shared.

import { useState } from "react";
import { DocumentBlank, View, TrashCan } from "@carbon/icons-react";
import { useAttachments, useDeleteAttachment, fetchAttachmentBlob, formatBytes, isSharedKey, type Attachment } from "../../../hooks/useAttachments";
import { font, fontSemi } from "../../styles/tokens";
import { formatStamp } from "../../../lib/helpers";

function Row({ rrId, file, onError }: { rrId: string; file: Attachment; onError: (m: string) => void }) {
  const remove = useDeleteAttachment(rrId);
  const shared = isSharedKey(file.field_key);

  async function open() {
    const win = window.open("", "_blank");
    try {
      const blob = await fetchAttachmentBlob(rrId, file.id);
      const url = URL.createObjectURL(blob);
      if (win) win.location.href = url;
      else { const a = document.createElement("a"); a.href = url; a.download = file.file_name; a.click(); }
    } catch (e) {
      win?.close();
      onError((e as Error).message);
    }
  }

  return (
    <div className="flex items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-900/50 px-3 py-2">
      <DocumentBlank size={16} className="text-neutral-500 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className={`text-[12px] text-neutral-100 truncate ${font}`}>{file.file_name}</p>
        <p className={`text-[10px] text-neutral-600 truncate ${font}`}>
          {formatBytes(file.size_bytes)} · {file.uploaded_by_name} · {formatStamp(file.uploaded_at) || file.uploaded_at}
          {!shared && ` · ${file.field_key.replace(/-/g, " ")}`}
        </p>
      </div>
      <button type="button" onClick={open} title="Open" className="text-neutral-400 hover:text-blue-400 transition-colors p-1"><View size={16} /></button>
      {shared && (
        <button
          type="button"
          onClick={() => remove.mutate(file.id, { onError: (e) => onError((e as Error).message) })}
          disabled={remove.isPending}
          title="Remove"
          className="text-neutral-600 hover:text-red-400 transition-colors p-1 disabled:opacity-40"
        ><TrashCan size={16} /></button>
      )}
    </div>
  );
}

export function RRFilesPanel({ rrId }: { rrId: string }) {
  const { data: files = [], isLoading } = useAttachments(rrId);
  const [error, setError] = useState<string | null>(null);
  const shared = files.filter((f) => isSharedKey(f.field_key)).sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at));
  const fields = files.filter((f) => !isSharedKey(f.field_key));

  const group = (title: string, list: Attachment[]) =>
    list.length > 0 && (
      <div className="flex flex-col gap-2">
        <p className={`text-[11px] uppercase tracking-wide text-neutral-500 ${fontSemi}`}>{title} ({list.length})</p>
        {list.map((f) => <Row key={f.id} rrId={rrId} file={f} onError={setError} />)}
      </div>
    );

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 flex flex-col gap-5">
      {isLoading && <p className={`text-neutral-600 text-[12px] ${font}`}>Loading…</p>}
      {!isLoading && files.length === 0 && (
        <p className={`text-neutral-600 text-[12px] leading-relaxed ${font}`}>
          No files yet. Use the paperclip in the chat to share a document. It is saved with this RR, so anyone reviewing it can open it from here.
        </p>
      )}
      {group("Shared in chat", shared)}
      {group("Attached to the RR document", fields)}
      {error && <p className={`text-[11px] text-red-400 ${font}`}>{error}</p>}
    </div>
  );
}
