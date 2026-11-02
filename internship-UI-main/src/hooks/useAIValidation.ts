import { useCallback, useRef, useState } from "react";
import { validateTurn, describeAgentError, type ReviewerRole, type ValidationResult } from "../lib/rrAgentClient";
import { buildValidationState } from "../lib/validationState";
import type { ServerRR } from "./useRRs";

/** Runs the agent's audit of the saved RR for the "Validate with AI" button. */
export function useAIValidation(rr: ServerRR | undefined, reviewerRole: ReviewerRole, scope: "form" | "document" = "form") {
  const threadId = useRef(crypto.randomUUID());
  const [result, setResult] = useState<ValidationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async () => {
    if (!rr) { setError("Open an RR first — there is nothing saved to validate."); return; }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      setResult(await validateTurn(threadId.current, reviewerRole, buildValidationState(rr, scope), "validate all"));
    } catch (err) {
      setError(`The AI review isn't available right now (${describeAgentError(err)}). The checks above still apply.`);
    } finally {
      setLoading(false);
    }
  }, [rr, reviewerRole, scope]);

  return { result, loading, error, run };
}
