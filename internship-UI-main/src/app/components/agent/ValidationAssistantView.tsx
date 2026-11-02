// ValidationAssistantView — the reviewer-side RR Assistant, visible to the
// RR Team / RR Manager / Privacy / TOPs roles. RR-SCOPED: it audits ONE RR's
// drafted state (read from that RR's localStorage snapshot) via the rr-agent
// /agents/validate endpoint. It never fills fields — replies carry a
// recommendation chip plus per-field findings ranked blocker → warning → info.

import { useState, useRef, useEffect } from "react";
import { Ai, SendAlt, CheckmarkFilled, WarningAlt, Information, Error as ErrorIcon } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import { validateTurn, describeAgentError } from "../../../lib/rrAgentClient";
import type { ReviewerRole, ValidationFinding, ValidationResult } from "../../../lib/rrAgentClient";
import type { UserRole } from "../sidebar/types";
import { useRR } from "../../../hooks/useRRs";
import { buildValidationState } from "../../../lib/validationState";

function reviewerRoleFor(role: UserRole): ReviewerRole {
  if (role === "rr-manager" || role === "privacy" || role === "tops") return role;
  return "rr-team";
}

interface ReviewMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
  result?: ValidationResult;
  loading?: boolean;
  timestamp: string;
}

function now() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

const SEVERITY_STYLE: Record<ValidationFinding["severity"], { icon: React.ReactNode; cls: string }> = {
  blocker: { icon: <ErrorIcon size={13} />, cls: "text-red-400 border-red-900/40 bg-red-500/5" },
  warning: { icon: <WarningAlt size={13} />, cls: "text-amber-400 border-amber-900/40 bg-amber-500/5" },
  info: { icon: <Information size={13} />, cls: "text-blue-400 border-blue-900/40 bg-blue-500/5" },
};

const RECOMMENDATION_STYLE: Record<ValidationResult["recommendation"], string> = {
  approve: "text-green-400 bg-green-500/10 border-green-900/40",
  "request-changes": "text-amber-400 bg-amber-500/10 border-amber-900/40",
  reject: "text-red-400 bg-red-500/10 border-red-900/40",
};

const RECOMMENDATION_LABEL: Record<ValidationResult["recommendation"], string> = {
  approve: "Approve",
  "request-changes": "Request changes",
  reject: "Reject",
};

const SEVERITY_ORDER: ValidationFinding["severity"][] = ["blocker", "warning", "info"];

function FindingsCard({ result }: { result: ValidationResult }) {
  const ordered = [...result.findings].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity)
  );
  return (
    <div className="mt-3 flex flex-col gap-2">
      <span
        className={`self-start px-2.5 py-1 rounded-full text-[11px] font-medium border ${fontSemi} ${RECOMMENDATION_STYLE[result.recommendation]}`}
      >
        {RECOMMENDATION_LABEL[result.recommendation]}
      </span>
      {ordered.map((finding, i) => (
        <div key={i} className={`border rounded-lg px-3 py-2 ${SEVERITY_STYLE[finding.severity].cls}`}>
          <div className="flex items-center gap-1.5 mb-0.5">
            {SEVERITY_STYLE[finding.severity].icon}
            <span className={`text-[11px] uppercase tracking-wide ${fontSemi}`}>{finding.severity}</span>
            <span className="text-[11px] text-neutral-500">
              {finding.page} · {finding.field}
            </span>
          </div>
          <p className={`text-[12px] text-neutral-300 leading-relaxed ${font}`}>{finding.message}</p>
        </div>
      ))}
    </div>
  );
}

export function ValidationAssistantView({ role, rrId }: { role: UserRole; rrId?: string }) {
  const reviewerRole = reviewerRoleFor(role);
  const { data: savedRR } = useRR(rrId ?? "");
  const threadIdRef = useRef(crypto.randomUUID());
  const scrollRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ReviewMessage[]>([
    {
      id: uid(),
      role: "assistant",
      text: rrId
        ? `This review thread is scoped to this RR — I'm auditing its current draft as ${reviewerRole}. Ask about a specific field, or say "validate all".`
        : `I'm the RR Validation Assistant, reviewing as ${reviewerRole}. Open an RR to audit its draft — completeness, cross-page consistency, and the checks your team cares about.`,
      timestamp: now(),
    },
  ]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function handleSend(text: string) {
    const userMsg: ReviewMessage = { id: uid(), role: "user", text, timestamp: now() };
    const thinkingId = uid();
    setMessages((m) => [
      ...m,
      userMsg,
      { id: thinkingId, role: "assistant", text: "Reviewing…", loading: true, timestamp: now() },
    ]);

    let reply: string;
    let result: ValidationResult | undefined;
    try {
      // What is saved on the server for the open RR, not whatever the drafting assistant cached locally
      result = await validateTurn(
        threadIdRef.current,
        reviewerRole,
        savedRR ? buildValidationState(savedRR) : {},
        text
      );
      reply = result.reply;
    } catch (err) {
      reply = `I couldn't reach the RR Agent service (${describeAgentError(err)}) — try again shortly.`;
    }

    setMessages((msgs) =>
      msgs.map((m) => (m.id === thinkingId ? { ...m, loading: false, text: reply, result } : m))
    );
  }

  function submit() {
    if (!draft.trim()) return;
    handleSend(draft.trim());
    setDraft("");
  }

  return (
    <div className={`flex-1 flex flex-col overflow-hidden bg-[#000000] ${font}`}>
      {/* Header */}
      <div className="px-6 py-4 border-b border-neutral-800 flex items-center justify-between shrink-0">
        <div>
          <h1 className={`text-neutral-50 text-lg ${fontSemi}`}>RR Validation Assistant</h1>
          <p className="text-neutral-500 text-sm">Audit one RR at a time — findings stay with its thread</p>
        </div>
        <div className="flex items-center gap-2.5">
          {rrId && savedRR && (
            <span
              title={savedRR.display_id ? undefined : `Internal id ${rrId}. The RR number is issued once the RR Team passes the release form.`}
              className={`px-2.5 py-1 rounded-md text-[12px] ${fontSemi} text-blue-300 bg-blue-500/10 border border-blue-500/35 tracking-wide`}
            >
              {savedRR.display_id ?? "No RR number yet"}
            </span>
          )}
          <span className="px-3 py-1 rounded-full text-[12px] text-neutral-300 border border-neutral-700 bg-neutral-900">
            Reviewing as {reviewerRole}
          </span>
        </div>
      </div>

      {/* Thread */}
      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1 bg-neutral-950 flex flex-col h-full">
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4">
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                <div className={`flex items-start gap-2 max-w-[75%] ${m.role === "user" ? "flex-row-reverse" : ""}`}>
                  {m.role === "assistant" && (
                    <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                      <Ai size={12} className="text-white" />
                    </div>
                  )}
                  <div
                    className={`rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${font} ${
                      m.role === "user"
                        ? "bg-blue-600 text-white rounded-tr-sm"
                        : "bg-neutral-900 text-neutral-200 border border-neutral-800 rounded-tl-sm"
                    } ${m.loading ? "opacity-60 animate-pulse" : ""}`}
                  >
                    {m.text}
                    {m.result && m.result.findings.length > 0 && <FindingsCard result={m.result} />}
                    {m.result && m.result.findings.length === 0 && !m.loading && (
                      <div className="mt-2 flex items-center gap-1.5 text-green-400 text-[12px]">
                        <CheckmarkFilled size={13} />
                        No findings for this check
                      </div>
                    )}
                  </div>
                </div>
                <span className="text-[10px] text-neutral-600 mt-1 px-1">{m.timestamp}</span>
              </div>
            ))}
          </div>

          {/* Composer */}
          <div className="border-t border-neutral-800 p-3 shrink-0">
            <div className="flex gap-2 mb-2">
              {["validate all", "check the source approvals", "is the ETA realistic?"].map((q) => (
                <button
                  key={q}
                  onClick={() => handleSend(q)}
                  className={`px-2.5 py-1 rounded-full text-[11px] text-neutral-400 border border-neutral-800 hover:border-neutral-600 hover:text-neutral-200 transition-colors ${font}`}
                >
                  {q}
                </button>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <textarea
                className={`flex-1 bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2.5 text-[13px] text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-600 transition-colors resize-none ${font}`}
                rows={2}
                placeholder={rrId ? `Ask about ${savedRR?.display_id ?? "this RR"}, or say "validate all"...` : 'Ask about a field, or say "validate all"...'}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <button
                onClick={submit}
                disabled={!draft.trim()}
                className="w-9 h-9 rounded-full bg-blue-600 hover:bg-blue-500 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors shrink-0"
              >
                <SendAlt size={14} className="text-white" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
