# Plan — keep raw PII out of the RR Document, and enforce the same labels in Unity Catalog

Written 2026-10-15. Built the same day (phases 1–4). Status: **phases 0–5 built, verified and deployed 2026-10-15; 6 DEFERRED 2026-10-16 (catalog `rr_lakebase` registered; nothing else created — see Phase 6); 7 partly done.** Tick boxes as each item is done AND verified
(a test or a live check, not "it typechecks").

## 1. Problem, in one paragraph

Authors type sample data into the RR Document, and the portal stores whatever they type, raw, in Lakebase
(`rr_document_sections`) and shows it to Privacy / RR Team / TOPs. A real email was stored on 2026-10-15
(RR-2026-008). Today the only control is a rule-based *warning* (`src/lib/piiScan.ts`). The goal: **the raw value
never reaches the database**, the author is told what was masked, and Unity Catalog applies the same labels to
analytics reads.

## 2. Design principles

1. **Classify by what the column is, not only what the value looks like.** The data dictionary's `PII Flag` and
   PII-looking column names decide first; value patterns (email, phone, card, PAN, Aadhaar-style) are the backstop.
2. **Mask on the server, before the write.** The browser is not trusted; nothing raw is persisted.
3. **Format-preserving, never gibberish.** `s***@gmail.com`, `********3210` — a reviewer still sees the shape.
4. **Never silent.** Every save returns a report of what was masked; the author sees it; Privacy sees that it happened.
5. **Idempotent.** Masking an already-masked value changes nothing (re-saving is safe).
6. **One rule set.** The same pure module classifies on client (pre-check) and server (enforcement).
7. **Fail safe.** If a table can't be parsed, it is stored as-is and flagged in the report — never dropped.

## 3. What is in scope

| Kind | Field keys | Columns |
|---|---|---|
| Dictionaries (the classification source) | `infosec-dict`, `tbl-dict` | Column, Data Type, Nullable, Description, **PII Flag** |
| Sample-value tables (what gets masked) | `infosec-sample`, `tbl-sample-data`, `minor-sample`, `bug-sample` | Table Name, Column Name, Sample Value 1–3 |
| Sample-value table, no table name | `tbl-sample` | Column Name, Sample Value 1–3 |

Out of scope for v1 (stated limits): free-text fields (brief, descriptions, steps), uploaded files and screenshots,
the RR Form's own fields, and raw values already captured in Lakebase point-in-time history (see §9).

## 4. Rules

**Which columns are PII** (any one is enough):
- the author set `PII Flag` to Yes / Y / true / 1 for that column (any dictionary);
- the column name contains a PII token (`email`, `mobile`, `phone`, `first_name`, `dob`, `address`, `account`, `card`, `ssn`, `aadhaar`, `pan`, `passport`, …) — matched on whole tokens, snake / camel case, so `panel_id` and `company` are not caught;
- *unless* the name also has a benign suffix token (`type`, `status`, `flag`, `count`, `code`, `category`) — so `account_type` is not masked.

**How a value is masked** (value pattern decides the format; a PII column with no pattern gets the generic mask):

| Kind | Example in → out |
|---|---|
| email | `a.person@example.com` → `a***@example.com` |
| phone / MSISDN | `+91 98765 43210` → `********3210` |
| card (Luhn) | `4111 1111 1111 1111` → `**** **** **** 1111` |
| PAN | `ABCDE1234F` → `AB*****34F`… `AB******F` |
| Aadhaar-style | `2345 6789 0123` → `********0123` |
| anything else in a PII column | `Alice` → `A****` (first character, then stars, length capped at 8) |

Untouched: empty cells, values that already contain `*`, `#` or `xxx` (already masked), and every value in a non-PII
column that matches no pattern. The classifier lives in **one pure module** used by both sides.

Decision needed (§10): whether an author may un-flag a PII-looking column. **Recommended for v1: no override** —
the column is masked, Privacy is the escalation.

## 5. Phases

### Phase 0 — Confirm decisions (5 min, blocks everything)
- [x] Answers to §10 (2026-10-15): **1 override = yes, with a reason** (PII Flag = No + Description starting "Not PII: <reason>" un-flags a name-only match (a plain description like "Phone" does not); value patterns still mask) · 2 free text = leave · 3 UC exemption = admins only · 4 permanent UC objects = **not yet** (phase 6 on hold)

### Phase 1 — Shared classification + masking module
- [x] `shared/pii.ts` (pure, no imports): token list, benign-suffix list, `looksLikePiiColumn`, `valueKind`, `maskValue`, `classifyColumns(dictRows)`, `maskSampleTable(rows, piiColumns)` → `{ rows, report }`
- [x] Move `sampleValueKind`, `looksLikePiiColumn` out of `src/lib/piiScan.ts` into it; `piiScan` re-imports (no behaviour change)
- [x] Import works from the Vite build **and** the server's esbuild bundle (fallback if not: duplicate under `server/lib/` + a parity test)
- [x] Unit tests: every format above, idempotence, masked-input untouched, benign-suffix exclusion, name-only column, value-only pattern, flagged-by-author, malformed rows, empty table, report counts

### Phase 2 — Enforce on the server (the actual fix)
- [x] In `PATCH /rrs/:id` (`server/routes/rrs.ts`): before `saveDocumentFields`, parse the incoming sample tables; classify using dictionaries from the payload, **else from the stored** `infosec-dict` / `tbl-dict` (one extra query, so saving only a sample table still works)
- [x] Mask, persist only masked values; return `masking_report: [{ field, table, column, count, kind, reason }]` and the masked `form_data` in the PATCH response
- [x] System key `masking-report` (server-written, last save's summary); clients may not write it (rejected like any invalid key)
- [x] Live end-to-end checks (`e2e-live/masking.mjs`, 14/14): raw email saved → stored value masked; response carries the report; re-save is a no-op; a dictionary-only save doesn't unmask; non-PII column untouched; stored dictionary used when the payload has none; malformed JSON stored as-is and reported

### Phase 3 — Author and reviewer experience
- [x] After Save, apply the server's masked values to the page (tables are local-state: remount them from the response)
- [x] Notice after Save: "Masked 4 values before saving — `customers.customer_email` (3), `customers.mobile_no` (1). The originals were not stored."
- [x] Pre-check wording: "These values will be masked when you save" (was "isn't masked")
- [x] `PrivacyChecklist`: row "Masked on save — N values (last save)" read from `masking-report`; scan still runs on stored (masked) data
- [x] Same on Normal, Minor RR and Bug Fix pages

### Phase 4 — Backfill what is already stored
- [x] One-off script (`server/scripts/mask-existing.ts`) (admin-scoped SQL): re-mask every stored sample table with the same module, print counts per RR (known: RR-2026-008 holds raw emails)
- [x] Dry-run first (report only), then apply; keep the script in `scripts/` with its output logged in `SESSION_LOG.md`

### Phase 5 — Typed projection for governance (migration `0011`)
- [x] `rr_sample_rows` and `rr_dictionary_rows`, owned by the app role (so Unity Catalog can read them — the existing document tables fail through UC because `rr_visible()` uses an unqualified table name and needs an owner-only fix)
- [x] Columns: rr_id, source_key, row_order, table_name, column_name, sample_value_1–3, `is_pii`, `pii_reason` (`flag` | `name` | `pattern`) · dictionary: column_name, data_type, nullable, description, pii_flag
- [x] Derived on every save from the **masked** JSON (JSON stays the UI's source of truth — low risk, UI unchanged); backfilled from existing documents
- [x] Access in routes via the existing visibility check (no new RLS helper function)

### Phase 6 — Unity Catalog policy (tested in the spike; needs a permanent catalog) — DEFERRED 2026-10-16
**Why deferred:** nothing reads `rr_sample_rows` / `rr_dictionary_rows` through Unity Catalog (the portal reads the JSON in `rr_document_sections`; no dashboard, Genie space or search index uses them), and values are already masked on save, so no reader sees raw data. The planned analytical dashboard uses RR statistics, not sample values. **Revisit if** those tables are ever exposed through a Databricks tool (AI/BI dashboard, Genie, notebooks). To resume: run `server/scripts/grant-uc-reader.ts "<uc owner role>"`, check `databricks tables list rr_lakebase rr_portal`, then the steps below. Legacy `rr_sample_data_rows` / `rr_table_sample_rows` are empty and unused; never exposed.
- [x] Register the Lakebase database as a catalog (`POST /api/2.0/postgres/catalogs?catalog_id=rr_lakebase`) — done, ACTIVE, no schemas yet
- [ ] Governed tag `rr_pii` (tag policy); tag `sample_value_1–3` columns
- [ ] Mask function in a governance schema + ABAC policy `COLUMN MASK … TO account users EXCEPT <pii_readers group>`
- [ ] Verify: a non-exempt principal reads masked values; an exempt one reads stored (already portal-masked) values; document the group membership steps
- [ ] Note in the doc what this does and does not cover: reads *through Unity Catalog* only — the portal's own reads rely on Phase 2

### Phase 7 — Verify and ship
- [ ] Unit tests + `tsc` (frontend and server) green
- [ ] Full live end-to-end run extended and passing; cleanup deletes only what it created
- [ ] Rebuild, commit, **one** deploy
- [ ] Browser walk-through script for the user
- [ ] Update `PROJECT_CHECKLIST.md` and `SESSION_LOG.md`

## 6. Files expected to change

- **New:** `shared/pii.ts`, `src/tests/pii.test.ts`, `scripts/mask-existing.mjs`, `db/migrations/0011_pii_projection.sql`, `server/lib/` projection helper
- **Changed:** `src/lib/piiScan.ts`, `server/routes/rrs.ts`, `src/app/components/pages/RRDocumentFullPage.tsx`, `MinorRRPage.tsx`, `BugFixRRPage.tsx`, `src/app/components/shared/PrivacyChecklist.tsx`, `docForm.tsx`, `src/hooks/useRRs.ts` (response type), docs

## 7. Acceptance criteria

1. Saving `a.person@example.com` into any sample table stores `a***@example.com`; the database never holds the original.
2. Saving `Alice` under a PII-flagged (or PII-looking) column stores `A****`.
3. The author sees exactly what was masked; Privacy sees that masking happened.
4. Re-saving is a no-op; non-PII columns and already-masked values are untouched.
5. Existing stored samples are masked by the backfill.
6. Through Unity Catalog, a non-exempt reader sees masked values for tagged columns.
7. All checks above are automated (unit + live end-to-end), not just described.

## 8. Effort

| Phase | Time |
|---|---|
| 1 shared module + tests | 40 min |
| 2 server enforcement + live checks | 50 min |
| 3 UI | 40 min |
| 4 backfill | 20 min |
| 5 typed projection | 60 min |
| 6 Unity Catalog | 60 min |
| 7 verify + ship | 40 min |
| **Total** | **~5 hours** |

Phases 1–4 (~2.5 h) remove the exposure and are shippable on their own; 5–6 add governance and can follow.

## 9. Risks and honest limits

- **Raw values already written remain in Lakebase point-in-time history** until the restore window passes; the backfill masks current rows only.
- **False positives** (e.g. a 16-digit key that passes Luhn, a column called `account_type`): mitigated by the benign-suffix rule and format-specific masks; masked values are irreversible by design — authors keep real data in the source system.
- **Free text is not covered.** Someone can still paste an email into a description or step. The scan remains the second layer; extending masking to free text is a later decision.
- **Shared module drift:** one source file, plus a parity test if duplication is forced.
- **UI state:** tables keep local state, so the response must be re-applied after Save or the author keeps seeing raw text.
- **Unity Catalog:** the catalog, tag and policy are permanent workspace objects; policies mask UC reads only.

## 10. Open questions (need an answer before Phase 1)

1. **Override:** may an author un-flag a PII-looking column? Recommended: no, in v1.
2. **Descriptions and other free text:** mask them too, or leave to the scan? Recommended: leave (v1).
3. **Who sees stored values through Unity Catalog:** which group is exempt from the policy (`admins` only, or a new `pii_readers`)?
4. **OK to register a permanent catalog, a governed tag and a policy in this workspace** (Phase 6)? Reversible, but not a scratch object.
