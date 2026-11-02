// rrUndo.ts
// Remembering what an RR held before the assistant changed it, so the change can be taken back.
// The values come back in the form PATCH /rrs/:id accepts: blank text and number fields as null, the linked
// use case / ARB as "" (which clears the link), and the use case descriptions as a plain list.

import type { ServerRR } from "../hooks/useRRs";

export function previousValues(rr: ServerRR | undefined, columns: string[]): Record<string, unknown> {
  if (!rr) return {};
  const row = rr as unknown as Record<string, unknown>;
  return Object.fromEntries(columns.map((col) => {
    if (col === "use_cases") return [col, (rr.use_cases ?? []).map((u) => u.description)];
    const v = row[col];
    if (col === "use_case_number" || col === "arb_number") return [col, (v as string | null) ?? ""];
    return [col, v ?? null];
  }));
}
