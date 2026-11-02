import type { ReactNode } from "react";
import { font, fontSemi } from "../../styles/tokens";
import { parseTableRows, tableHasData } from "./tableData";
import { scanPii } from "../../../lib/piiScan";
import { RETENTION_YES_TEXT, RETENTION_NO_TEXT } from "./docConfig";

// The Privacy gate (process step 9) "confirms no PII exposure". This panel shows, from what the
// author has actually saved, the things that decide it: the automated PII scan, the Infosec approval
// mail (#38) and — for Normal RR — the retention rule. The author sees the same thing as a pre-check
// before submitting. A rule-based aid, never a verdict, and it blocks nothing.

function StatusRow({ ok, label, detail, flag }: { ok: boolean | null; label: string; detail: string; flag?: ReactNode }) {
  const mark = ok === null ? "–" : ok ? "✓" : "✗";
  const cls = ok === null ? "text-neutral-600" : ok ? "text-green-500" : "text-red-400";
  return (
    <li className={`flex gap-2 text-[12px] ${font}`}>
      <span className={`w-3 shrink-0 ${cls}`}>{mark}</span>
      <span className="text-neutral-300">{label}</span>
      <span className="text-neutral-600">— {detail}</span>
      {flag}
    </li>
  );
}

export function PrivacyChecklist({
  mode, dictionary, samples, maskingReport, attached, retentionAnswer, showRetention = false, piiTag, piiVerifiedBy, flagFor,
}: {
  mode: "privacy" | "reviewer" | "author";
  dictionary?: string;      // saved JSON of the Data Dictionary table (Normal RR only)
  samples?: string;         // saved JSON of the Sample Data table
  maskingReport?: string;   // server-written summary of the last save's masking (rr_document_sections 'masking-report')
  attached: string[];       // field keys that have a stored file
  retentionAnswer?: string; // "Yes" | "No" | undefined  (Normal RR only)
  showRetention?: boolean;
  piiTag?: string;          // "Yes" | "No" | "NA" | undefined: Databricks PII tag applied (Normal RR only)
  piiVerifiedBy?: string;   // who verified the tag
  /** For a reviewer: a flag button for a field that is not on this page (the PII tag and the retention answer live on the
   *  Table Information tab, which Privacy cannot open). Flagging sends the developer to that field. */
  flagFor?: (fieldKey: string) => ReactNode;
}) {
  const dict = parseTableRows(dictionary, ["Column", "Data Type", "Nullable", "Description", "PII Flag"]) ?? [];
  const piiColumns = dict.filter((r) => /^(y|yes|true|1)$/i.test(r["PII Flag"].trim())).length;
  const findings = scanPii(dictionary, samples);
  const mail = attached.includes("infosec-approval");
  const retentionMail = attached.includes("retention-approval");
  const hasTables = tableHasData(dictionary) || tableHasData(samples);

  let masked: number | null = null;
  try {
    const t = maskingReport ? (JSON.parse(maskingReport) as { total?: unknown }).total : undefined;
    if (typeof t === "number") masked = t;
  } catch { /* unreadable summary: show nothing */ }

  const title = mode === "author" ? "Pre-check before you submit" : mode === "privacy" ? "What to verify" : "Privacy checks";
  const shown = findings.slice(0, 8);

  return (
    <div className="mb-6 rounded-xl border border-neutral-800 bg-neutral-950 px-4 py-3">
      <p className={`text-xs text-neutral-400 mb-2 ${fontSemi}`}>{title}</p>
      <ul className="flex flex-col gap-1.5">
        <StatusRow
          ok={!hasTables ? null : findings.length === 0}
          label="Automated PII scan"
          detail={!hasTables ? "nothing entered yet" : findings.length === 0 ? "no concerns found" : `${findings.length} to look at`}
        />
        {masked !== null && (
          <StatusRow
            ok={true}
            label="Masked on save"
            detail={masked ? `${masked} sample value${masked === 1 ? "" : "s"} masked by the portal (last save) — originals not stored` : "nothing needed masking (last save)"}
          />
        )}
        <StatusRow ok={mail} label="Infosec / PII approval mail (#38)" detail={mail ? "attached" : "not attached"} />
        {showRetention && (
          <StatusRow
            ok={retentionAnswer === "Yes" ? retentionMail : retentionAnswer === "No" ? true : null}
            flag={flagFor?.("tbl-retention-gt1y")}
            label="Retention"
            detail={
              retentionAnswer === "Yes" ? (retentionMail ? `${RETENTION_YES_TEXT}, approval mail attached` : `${RETENTION_YES_TEXT}, approval mail missing`)
              : retentionAnswer === "No" ? RETENTION_NO_TEXT
              : "not answered (Table Information tab)"
            }
          />
        )}
        {piiTag !== undefined && (
          <StatusRow
            ok={piiTag === "Yes" ? !!piiVerifiedBy?.trim() : piiTag === "No" ? (piiColumns === 0 ? true : false) : null}
            flag={flagFor?.("tbl-pii-tag")}
            label="Databricks PII tag"
            detail={
              piiTag === "Yes" ? (piiVerifiedBy?.trim() ? `applied, verified by ${piiVerifiedBy.trim()}` : "applied, nobody named as verifier")
              : piiTag === "No" ? (piiColumns === 0 ? "no PII columns, no tag needed" : `not applied, but ${piiColumns} PII-flagged column${piiColumns === 1 ? "" : "s"}`)
              : piiTag === "NA" ? "marked not applicable"
              : "not answered (Table Information tab)"
            }
          />
        )}
        {dictionary !== undefined && <StatusRow ok={null} label="PII-flagged columns" detail={`${piiColumns} in the data dictionary`} />}
      </ul>

      {shown.length > 0 && (
        <div className="mt-3 border-t border-neutral-800 pt-2">
          <p className={`text-[11px] text-neutral-500 mb-1 ${font}`}>Worth a second look</p>
          <ul className="flex flex-col gap-1">
            {shown.map((f, i) => (
              <li key={i} className={`text-[12px] flex gap-2 ${font}`}>
                <span className={f.severity === "high" ? "text-red-400" : "text-amber-400"}>●</span>
                <span className="text-neutral-300"><span className="text-neutral-500">{f.where}:</span> {f.message}</span>
              </li>
            ))}
            {findings.length > shown.length && <li className={`text-[11px] text-neutral-600 ${font}`}>+{findings.length - shown.length} more</li>}
          </ul>
        </div>
      )}

      <p className={`text-[11px] text-neutral-600 mt-3 ${font}`}>
        {mode === "author"
          ? "A rule-based check, not a verdict — fix what applies; Privacy makes the call."
          : "A rule-based aid, not a verdict. Use the flag button beside a table, the mail, the retention answer or the PII tag to send it back to the developer with a comment."}
      </p>
    </div>
  );
}
