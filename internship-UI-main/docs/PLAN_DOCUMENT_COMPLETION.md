# Plan — finish the RR Document so the whole review chain is real  (DONE 2026-10-15)

Written 2026-10-15. Closes the four gaps left after the RR Document persistence work (commit 54f8779).
Tick boxes as each item is done AND verified. "Verified" = a test or live check, not "it typechecks".

## Findings that shape the plan

- `UploadZone` / `ScreenshotCard` only keep the **file name** in local state — the file is never read or sent. Every "upload" today is cosmetic.
- There is no file storage. Options: Unity Catalog Volume (needs a volume + grants + Files API, unverified on Free Edition) or **Postgres `bytea` in Lakebase** (works today, no new infra, RLS applies). Choice: `bytea`, 8 MB cap, allow-listed types; `storage_path` is `db:<id>` so moving to a Volume later is a backend-only change.
- "Automated" fields are static captions ("Auto-filled from CMDB…"). Some can be **derived from data the portal already holds**; the rest are external systems we don't integrate with and should say so.
- Minor RR has 6 tables, 5 upload/screenshot widgets, 5 automated fields (one hard-coded "RR-2024-089"); Bug Fix has 2 tables and 3 inputs.

## Phase 1 — File storage (backend)

- [x] Migration `0010_attachment_blobs.sql`: `rr_attachment_blobs(attachment_id PK → rr_attachments ON DELETE CASCADE, data bytea)`; applied as the app role
- [x] `server/routes/attachments.ts`: upload (multipart; one file per `field_key`, a new upload replaces), list, download, delete
- [x] Rules: ≤ 8 MB; allow-list png / jpg / pdf / txt / csv / eml / msg; filename sanitised; served with `nosniff`
- [x] Authorisation: upload/delete needs edit rights on the RR (`canModifyRR`); read follows RR visibility (RLS); reviewers read-only
- [x] Live end-to-end checks: upload as developer → list and byte-identical download as Privacy → replace → delete → reviewer upload refused → bad type / oversize refused

## Phase 2 — File storage (UI)

- [x] `useAttachments` hook (list / upload / delete / authenticated blob fetch — the token is a header, not a cookie)
- [x] `AttachmentField` component: drop zone, file row (name, size, view, remove), image thumbnail, read-only mode for reviewers
- [x] Wire Normal RR: DFD upload + 4 test-result screenshots; Minor RR: its 5 upload widgets
- [x] **#38 Infosec Approval mail**: attachment field on the Infosec tab (Normal) and equivalent place in Minor / Bug Fix
- [x] **Retention**: "Retention over 1 year?" Yes/No; Yes requires a `retention-approval` attachment
- [x] Validation lists treat an upload as present only when a file is actually stored

## Phase 3 — "Automated" fields from real data

- [x] `GET /rrs/:id/document-context`: source-access requests (path, status, owner, justification), Ranger / Business approval requests for the RR, parent RR + parent use case, ARB and use case, attachment summary
- [x] `DerivedField` component (shows the derived facts, read-only, with their source)
- [x] Replace: Source Information Owner, Source Approval, Ranger Policies, Minor RR "Parent RR number"
- [x] External-only fields (Connectivity Information, AD / ITSM user info): become honest manual entries, saved, with the "JIBDL → NA, else attach TOPS confirmation" rule noted

## Phase 4 — PII scan and the Privacy checklist

- [x] `src/lib/piiScan.ts` (pure): flags PII-looking column names whose PII Flag isn't Yes; unmasked emails / phone numbers / card numbers (Luhn) / PAN / Aadhaar-style IDs in sample rows
- [x] Unit tests for the scanner, including masked values and false positives
- [x] Privacy panel: scan findings, #38 mail present / missing, retention rule status — live from saved data
- [x] Same scan shown to the author on the Infosec tab as a pre-check

## Phase 5 — Minor RR and Bug Fix documents

- [x] Minor RR: wire 6 tables + remaining fields to saved keys; remove hard-coded values
- [x] Bug Fix: wire 2 tables; check its inputs save
- [x] Both: form mounts after saved data loads; validation lists read real values; real RR number in headers
- [x] Live check: a Minor and a Bug Fix RR round-trip document content to a reviewer

## Phase 6 — Verify and ship

- [x] Extend the live end-to-end run (attachments, document-context) and rerun; cleanup deletes only what it created
- [x] Unit tests + `tsc` (frontend and server) green
- [x] Rebuild, commit, one deploy
- [x] Browser walk-through script for the full process, written for the user
- [x] Update `PROJECT_CHECKLIST.md`

## Out of scope (stays on the roadmap)

- Unity Catalog Volume storage (replaces `bytea`); virus scanning of uploads
- Real CMDB / vault / Ranger integrations for the external-only fields
- A typed `rr_*_rows` schema for document tables (JSON-per-field is what silver/gold will explode later)

## Outcome

- Verified by: attachment route checks (17/17), the full live end-to-end run (61/61, includes files, derived facts,
  Minor RR and Bug Fix documents), 48 frontend unit tests (PII scanner, table helpers), typecheck of frontend and server.
- Not verified: the screens themselves in a browser — that is the walk-through that follows deployment.

## Found while doing it (not in the original plan)

- Minor RR printed **fabricated approvals** for every RR (Infosec "Approved · 10 Jun 2025", business approval "D. Sharma",
  parent RR "RR-2024-089", a Jira story) and gave reviewers an editable blank form with no way to flag a field. Replaced with
  derived data, real files, read-only review and flag buttons.
- Bug Fix had a self-declared "Infosec Approval: Approved / Pending / Not Required" button group with nothing behind it.
- The document's AI-validation list fed hard-coded sample values (and hard-coded pass/fail statuses) into its checks.
- Ranger Policy approval page is local state only (nothing is saved), so "Ranger Policies" is a manual field.

## Known limits (deliberately left)

- Files are stored in Lakebase (`bytea`, 8 MB cap); a Unity Catalog Volume is the proper home for larger or more numerous files.
- No virus scanning of uploads.
- Connectivity, business end users, AD/ITSM and Ranger details are manual entries — those systems are not integrated.
- PII scan is rule-based (names, unmasked emails/phones/cards/PAN/Aadhaar-style IDs); it aids a reviewer, it does not decide.
- Document tables are stored as JSON per field, not typed rows.
