import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

// Files attached to an RR document field (server/routes/attachments.ts). One file per field key.

export interface Attachment {
  id: string;
  field_key: string;
  file_name: string;
  content_type: string | null;
  size_bytes: number;
  uploaded_at: string;
  uploaded_by_name: string;
}

// A document shared in a chat is stored like any attachment, under a key of its own (one file per key), so
// sharing a second file never replaces the first and the RR Document's field attachments are left alone.
export const newSharedKey = () => `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
export const isSharedKey = (key: string) => key.startsWith("chat-");

export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const ACCEPTED_EXTENSIONS = ["png", "jpg", "jpeg", "pdf", "txt", "csv", "eml", "msg"];

const BASE = import.meta.env.VITE_API_URL ?? "";
const authHeaders = (): Record<string, string> => {
  const token = localStorage.getItem("rr_token");
  return token ? { "X-RR-Token": token } : {};
};

// Why a file would be refused, checked in the browser first so the user hears it immediately.
export function checkFile(file: File): string | null {
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (!ACCEPTED_EXTENSIONS.includes(ext)) return `.${ext || "?"} files aren't accepted — use ${ACCEPTED_EXTENSIONS.join(", ")}`;
  if (file.size === 0) return "That file is empty";
  if (file.size > MAX_FILE_BYTES) return "File is too large (max 8 MB)";
  return null;
}

export function useAttachments(rrId?: string) {
  return useQuery<Attachment[]>({
    queryKey: ["attachments", rrId],
    queryFn: () => apiFetch<Attachment[]>(`/rrs/${rrId}/attachments`),
    enabled: !!rrId,
  });
}

export function useUploadAttachment(rrId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ fieldKey, file }: { fieldKey: string; file: File }) => {
      const problem = checkFile(file);
      if (problem) throw new Error(problem);
      const body = new FormData();
      body.append("field_key", fieldKey);
      body.append("file", file);
      // No Content-Type here: the browser must set the multipart boundary itself.
      const res = await fetch(`${BASE}/rrs/${rrId}/attachments`, { method: "POST", headers: authHeaders(), body });
      if (!res.ok) {
        const parsed = await res.json().catch(() => null);
        throw new Error(parsed?.error ?? `Upload failed (${res.status})`);
      }
      return (await res.json()) as Attachment;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["attachments", rrId] }),
  });
}

export function useDeleteAttachment(rrId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (attId: string) => apiFetch<{ ok: boolean }>(`/rrs/${rrId}/attachments/${attId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["attachments", rrId] }),
  });
}

// The token travels in a header, not a cookie, so an <img src> or a plain link can't fetch a file —
// it is fetched here with the header and handed to the page as a blob.
export async function fetchAttachmentBlob(rrId: string, attId: string): Promise<Blob> {
  const res = await fetch(`${BASE}/rrs/${rrId}/attachments/${attId}/content`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Couldn't load the file (${res.status})`);
  return res.blob();
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
