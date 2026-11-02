// Lean client for the RR Agent's /agents/chat endpoint, used by
// FormAssistantView (the side-by-side representation of the RR Assistant).
//
// Unlike useAgentStream.ts (which drives the inline-card review loop over
// /agents/stream + /agents/resume SSE), this is a plain request/response
// conversation turn: send the chat history plus a snapshot of the current
// page state, get back a conversational reply and any fields the agent
// wants to fill.

export type AssistantPage = "rr-form" | "rr-document" | "source-approval" | "identifiers";

export interface AssistantChatMessage {
  role: "user" | "assistant";
  text: string;
}

export interface AssistantChatTurn {
  reply: string;
  page: AssistantPage;
  fields: Record<string, string>;
}

export type ReviewerRole = "rr-team" | "rr-manager" | "infosec" | "privacy" | "tops";

export interface ValidationFinding {
  page: "identifiers" | "rr-form" | "source-approval" | "rr-document";
  field: string;
  severity: "blocker" | "warning" | "info";
  message: string;
}

export interface ValidationResult {
  reply: string;
  recommendation: "approve" | "request-changes" | "reject";
  findings: ValidationFinding[];
}

/**
 * Runs one reviewer-side validation turn against the RR Agent: audits the
 * drafted RR on behalf of the given reviewer role, never fills it.
 */
export async function validateTurn(
  threadId: string,
  reviewerRole: ReviewerRole,
  formState: Record<string, unknown>,
  message: string,
  signal?: AbortSignal
): Promise<ValidationResult> {
  const token = localStorage.getItem("rr_token");
  const res = await fetch("/agents/validate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "X-RR-Token": token } : {}),
    },
    body: JSON.stringify({ thread_id: threadId, reviewer_role: reviewerRole, form_state: formState, message }),
    signal,
  });

  if (!res.ok) {
    const msg = await res.text().catch(() => res.statusText);
    throw new Error(msg || `RR Agent request failed (${res.status})`);
  }
  return res.json();
}

/**
 * Runs one conversational turn against the RR Agent. Throws if the request
 * fails so the caller can fall back to its local heuristic.
 */
export async function chatTurn(
  threadId: string,
  messages: AssistantChatMessage[],
  formState: Record<string, string>,
  page: AssistantPage,
  signal?: AbortSignal
): Promise<AssistantChatTurn> {
  const token = localStorage.getItem("rr_token");
  const res = await fetch("/agents/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "X-RR-Token": token } : {}),
    },
    body: JSON.stringify({ thread_id: threadId, messages, form_state: formState, page }),
    signal,
  });

  if (!res.ok) {
    const msg = await res.text().catch(() => res.statusText);
    throw new Error(msg || `RR Agent request failed (${res.status})`);
  }
  return res.json();
}

// When the agent app is asleep or restarting, the platform answers with a whole HTML page (its own
// "App Not Available" / login screen) instead of JSON, and that used to be pasted into the chat
// verbatim. Reduce any error to one short, readable line.
export function describeAgentError(err: unknown): string {
  const raw = err instanceof Error ? err.message : "";
  if (!raw) return "unknown error";
  if (/<!doctype|<html|<head/i.test(raw)) return "the agent app isn't responding yet — it may be starting up";
  return raw.length > 140 ? `${raw.slice(0, 140)}…` : raw;
}
