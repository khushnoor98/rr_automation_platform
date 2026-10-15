import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { query } from "../db/client.ts";
import { requireAuth, type JWTPayload } from "../middleware/auth.ts";
import { canModifyRR } from "./rrs.ts";

// Files attached to an RR document field (DFD, test screenshots, the Infosec approval mail, the
// retention approval). One file per (RR, field key): uploading again replaces it. Metadata lives in
// rr_attachments, bytes in rr_attachment_blobs (db/migrations/0010) until a Volume exists.
const attachments = new Hono<{ Variables: { user: JWTPayload } }>();
attachments.use("*", requireAuth);

export const MAX_FILE_BYTES = 8 * 1024 * 1024;
const FIELD_KEY = /^[A-Za-z0-9._-]{1,80}$/;

// Type is decided by the extension against this allow-list (never the client's Content-Type), and
// where cheap, confirmed by the file's first bytes. No SVG / HTML: nothing that can run script.
const TYPES: Record<string, { mime: string; magic?: number[] }> = {
  png: { mime: "image/png", magic: [0x89, 0x50, 0x4e, 0x47] },
  jpg: { mime: "image/jpeg", magic: [0xff, 0xd8, 0xff] },
  jpeg: { mime: "image/jpeg", magic: [0xff, 0xd8, 0xff] },
  pdf: { mime: "application/pdf", magic: [0x25, 0x50, 0x44, 0x46] },
  txt: { mime: "text/plain" },
  csv: { mime: "text/csv" },
  eml: { mime: "message/rfc822" },
  msg: { mime: "application/vnd.ms-outlook" },
};

function cleanName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  return base.replace(/[^A-Za-z0-9._ ()-]/g, "_").slice(0, 120) || "file";
}

async function rrVisible(id: string): Promise<boolean> {
  // The rrs read policy (RLS) hides RRs the caller may not see, so this doubles as the access check.
  return (await query("SELECT 1 FROM rrs WHERE id = ?", [id])).length > 0;
}

interface AttachmentRow {
  id: string; field_key: string; file_name: string; content_type: string | null;
  size_bytes: number; uploaded_at: string; uploaded_by_name: string;
}

// GET /rrs/:id/attachments
attachments.get("/:id/attachments", async (c) => {
  const id = c.req.param("id");
  if (!(await rrVisible(id))) return c.json({ error: "Not found" }, 404);
  const rows = await query<AttachmentRow>(
    `SELECT a.id, a.field_key, a.file_name, a.content_type, a.size_bytes, a.uploaded_at, u.name AS uploaded_by_name
     FROM rr_attachments a JOIN users u ON u.id = a.uploaded_by
     WHERE a.rr_id = ? ORDER BY a.uploaded_at`,
    [id]
  );
  return c.json(rows.map((r) => ({ ...r, size_bytes: Number(r.size_bytes) })));
});

// POST /rrs/:id/attachments — multipart: field_key + file
attachments.post(
  "/:id/attachments",
  bodyLimit({ maxSize: MAX_FILE_BYTES + 512 * 1024, onError: (c) => c.json({ error: "File too large (max 8 MB)" }, 413) }),
  async (c) => {
    const user = c.get("user");
    const id = c.req.param("id");

    const rr = (await query<{ created_by: string }>("SELECT created_by FROM rrs WHERE id = ?", [id]))[0];
    if (!rr) return c.json({ error: "Not found" }, 404);
    if (!(await canModifyRR(user, id, rr.created_by))) return c.json({ error: "Forbidden" }, 403);

    let form: Record<string, unknown>;
    try { form = await c.req.parseBody(); } catch { return c.json({ error: "Expected a multipart upload" }, 400); }
    const fieldKey = typeof form.field_key === "string" ? form.field_key : "";
    const file = form.file;
    if (!FIELD_KEY.test(fieldKey)) return c.json({ error: "Missing or invalid field_key" }, 400);
    if (!(file instanceof File)) return c.json({ error: "No file in the upload" }, 400);

    const name = cleanName(file.name);
    const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
    const type = TYPES[ext];
    if (!type) return c.json({ error: `.${ext || "?"} files aren't accepted — use ${Object.keys(TYPES).join(", ")}` }, 415);
    if (file.size === 0) return c.json({ error: "The file is empty" }, 400);
    if (file.size > MAX_FILE_BYTES) return c.json({ error: "File too large (max 8 MB)" }, 413);

    const bytes = Buffer.from(await file.arrayBuffer());
    if (type.magic && !type.magic.every((b, i) => bytes[i] === b)) {
      return c.json({ error: `That doesn't look like a real .${ext} file` }, 415);
    }

    // One file per field: replace whatever was there (the blob goes with it, ON DELETE CASCADE).
    await query("DELETE FROM rr_attachments WHERE rr_id = ? AND field_key = ?", [id, fieldKey]);
    const created = (await query<{ id: string }>(
      `INSERT INTO rr_attachments (rr_id, field_key, file_name, storage_path, content_type, size_bytes, uploaded_by)
       VALUES (?, ?, ?, 'db:pending', ?, ?, ?) RETURNING id`,
      [id, fieldKey, name, type.mime, bytes.length, user.userId]
    ))[0];
    await query("INSERT INTO rr_attachment_blobs (attachment_id, data) VALUES (?, ?)", [created.id, bytes]);
    await query("UPDATE rr_attachments SET storage_path = ? WHERE id = ?", [`db:${created.id}`, created.id]);

    return c.json({ id: created.id, field_key: fieldKey, file_name: name, content_type: type.mime, size_bytes: bytes.length }, 201);
  }
);

// GET /rrs/:id/attachments/:attId/content
attachments.get("/:id/attachments/:attId/content", async (c) => {
  const id = c.req.param("id");
  const meta = (await query<{ file_name: string; content_type: string | null }>(
    "SELECT file_name, content_type FROM rr_attachments WHERE id = ? AND rr_id = ?", [c.req.param("attId"), id]
  ))[0];
  if (!meta) return c.json({ error: "Not found" }, 404);
  const blob = (await query<{ data: Buffer }>("SELECT data FROM rr_attachment_blobs WHERE attachment_id = ?", [c.req.param("attId")]))[0];
  if (!blob) return c.json({ error: "File content is missing" }, 404);

  const inline = meta.content_type?.startsWith("image/") || meta.content_type === "application/pdf";
  return new Response(new Uint8Array(blob.data), {
    headers: {
      "Content-Type": meta.content_type ?? "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(meta.file_name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
});

// DELETE /rrs/:id/attachments/:attId
attachments.delete("/:id/attachments/:attId", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const rr = (await query<{ created_by: string }>("SELECT created_by FROM rrs WHERE id = ?", [id]))[0];
  if (!rr) return c.json({ error: "Not found" }, 404);
  if (!(await canModifyRR(user, id, rr.created_by))) return c.json({ error: "Forbidden" }, 403);
  await query("DELETE FROM rr_attachments WHERE id = ? AND rr_id = ?", [c.req.param("attId"), id]);
  return c.json({ ok: true });
});

export default attachments;
