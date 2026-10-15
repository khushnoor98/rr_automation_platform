import { useEffect, useRef, useState } from "react";
import { CloudUpload, TrashCan, View, DocumentBlank } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import {
  useAttachments, useUploadAttachment, useDeleteAttachment, fetchAttachmentBlob, formatBytes, ACCEPTED_EXTENSIONS,
  type Attachment,
} from "../../../hooks/useAttachments";

// One stored file for one document field (DFD, a test screenshot, the Infosec approval mail…).
// Authors can upload / replace / remove; reviewers (readOnly) can only view. Replaces the old
// UploadZone / ScreenshotCard, which only remembered a file *name* and never sent the file.

const ACCEPT = ACCEPTED_EXTENSIONS.map((e) => `.${e}`).join(",");
const isImage = (a: Attachment) => a.content_type?.startsWith("image/");

function useBlobUrl(rrId: string | undefined, a: Attachment | undefined, enabled: boolean) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!rrId || !a || !enabled) { setUrl(null); return; }
    let revoked = false;
    let made: string | null = null;
    fetchAttachmentBlob(rrId, a.id)
      .then((b) => { if (!revoked) { made = URL.createObjectURL(b); setUrl(made); } })
      .catch(() => setUrl(null));
    return () => { revoked = true; if (made) URL.revokeObjectURL(made); };
  }, [rrId, a?.id, enabled]);
  return url;
}

export function AttachmentField({
  rrId, fieldKey, label, hint, readOnly, variant = "zone", required,
}: {
  rrId?: string;
  fieldKey: string;
  label?: string;
  hint?: string;
  readOnly?: boolean;
  variant?: "zone" | "card";
  required?: boolean;
}) {
  const { data: files = [] } = useAttachments(rrId);
  const upload = useUploadAttachment(rrId);
  const remove = useDeleteAttachment(rrId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const file = files.find((f) => f.field_key === fieldKey);
  const thumb = useBlobUrl(rrId, file, variant === "card" && !!file && !!isImage(file));
  const error = localError ?? (upload.error as Error | null)?.message ?? (remove.error as Error | null)?.message ?? null;

  const send = (f: File | undefined) => {
    if (!f) return;
    setLocalError(null);
    upload.mutate({ fieldKey, file: f });
  };

  // Opened in a window created synchronously, because a window opened after an await is blocked.
  const view = async () => {
    if (!rrId || !file) return;
    const win = window.open("", "_blank");
    try {
      const blob = await fetchAttachmentBlob(rrId, file.id);
      const url = URL.createObjectURL(blob);
      if (win) win.location.href = url;
      else { const a = document.createElement("a"); a.href = url; a.download = file.file_name; a.click(); }
    } catch (e) {
      win?.close();
      setLocalError((e as Error).message);
    }
  };

  const shell = variant === "card"
    ? "border border-neutral-800 rounded-xl p-4 bg-neutral-900"
    : "border border-neutral-800 rounded-lg p-4 bg-neutral-900/40";

  return (
    <div className={shell} data-field={fieldKey}>
      {label && (
        <p className={`text-[13px] text-neutral-200 mb-1 ${fontSemi}`}>
          {label}{required && <span className="text-blue-500 ml-0.5">*</span>}
        </p>
      )}

      {!rrId ? (
        <p className={`text-[12px] text-neutral-600 ${font}`}>Select an RR on the RR Dashboard first, then attach files here.</p>
      ) : file ? (
        <div className="flex flex-col gap-2">
          {variant === "card" && thumb && (
            <img src={thumb} alt={file.file_name} className="w-full max-h-40 object-contain rounded-lg bg-neutral-800" />
          )}
          <div className="flex items-center gap-2">
            <DocumentBlank size={16} className="text-neutral-500 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className={`text-[13px] text-neutral-100 truncate ${font}`}>{file.file_name}</p>
              <p className={`text-[11px] text-neutral-600 ${font}`}>{formatBytes(file.size_bytes)} · {file.uploaded_by_name}</p>
            </div>
            <button type="button" onClick={view} className="text-neutral-400 hover:text-blue-400 transition-colors p-1" title="View">
              <View size={16} />
            </button>
            {!readOnly && (
              <button type="button" onClick={() => remove.mutate(file.id)} disabled={remove.isPending}
                className="text-neutral-600 hover:text-red-400 transition-colors p-1 disabled:opacity-40" title="Remove">
                <TrashCan size={16} />
              </button>
            )}
          </div>
          {!readOnly && (
            <button type="button" onClick={() => inputRef.current?.click()} disabled={upload.isPending}
              className={`self-start text-[11px] text-neutral-500 hover:text-neutral-300 transition-colors ${font}`}>
              {upload.isPending ? "Uploading…" : "Replace file"}
            </button>
          )}
        </div>
      ) : readOnly ? (
        <p className={`text-[12px] text-neutral-600 ${font}`}>{required ? "Missing — nothing was attached by the author." : "No file attached."}</p>
      ) : (
        <div
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); send(e.dataTransfer.files[0]); }}
          className={`border border-dashed rounded-lg p-4 flex flex-col items-center gap-1.5 cursor-pointer transition-colors ${
            dragging ? "border-blue-500 bg-blue-500/5" : "border-neutral-700 hover:border-neutral-500"
          }`}
        >
          <CloudUpload size={20} className="text-neutral-500" />
          <p className={`text-[12px] text-neutral-400 ${font}`}>{upload.isPending ? "Uploading…" : "Drop a file or click to browse"}</p>
          {hint && <p className={`text-[11px] text-neutral-600 text-center ${font}`}>{hint}</p>}
        </div>
      )}

      <input ref={inputRef} type="file" accept={ACCEPT} className="hidden"
        onChange={(e) => { send(e.target.files?.[0]); e.target.value = ""; }} />
      {error && <p className={`mt-2 text-[11px] text-red-400 ${font}`}>{error}</p>}
    </div>
  );
}
