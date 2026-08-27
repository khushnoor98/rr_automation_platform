export type RRSection =
  | "task_details"
  | "identifiers"
  | "use_case"
  | "deployment"
  | "delivery";

export interface DraftField {
  key: string;
  label: string;
  value: string;
}

export interface DraftCard {
  section: RRSection;
  title: string;
  confidence: "high" | "review";
  fields: DraftField[];
  accepted: boolean;
}

export interface Checkpoint {
  id: string;
  parentId: string | null;
  label: string;
  detail: string;
  kind: "agent" | "edit" | "accept";
  createdAt: string;
  compacted: boolean;
}

export interface ContextUsage {
  liveTokens: number;
  windowTokens: number;
  activePct: number;
  compactedPct: number;
  autoCompact: boolean;
}

export type AgentEvent =
  | { type: "message.delta"; text: string }
  | { type: "card.draft"; card: DraftCard }
  | { type: "card.updated"; section: RRSection; card: DraftCard }
  | { type: "checkpoint.created"; checkpoint: Checkpoint }
  | { type: "context.usage"; usage: ContextUsage }
  | { type: "state.compacted"; removedCheckpointIds: string[]; summaryId: string }
  | { type: "interrupt"; reason: "await_review"; section?: RRSection }
  | { type: "approvals.routed"; stages: { name: string; state: string }[] }
  | { type: "error"; message: string }
  | { type: "done" };

export type Phase = "idle" | "streaming" | "interrupted" | "done" | "error";

export type TimelineEntry =
  | { kind: "message"; role: "user" | "assistant"; text: string }
  | { kind: "card"; card: DraftCard };

export interface AgentVM {
  phase: Phase;
  timeline: TimelineEntry[];
  checkpoints: Checkpoint[];
  contextUsage: ContextUsage | null;
  interruptSection: RRSection | null;
  threadId: string;
  error: string | null;
  approvalStages: { name: string; state: string }[];
}
