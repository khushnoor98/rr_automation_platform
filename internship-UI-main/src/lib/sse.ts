import type { AgentEvent } from "./agentTypes";

// Pure SSE frame parser — split on blank lines, extract data: lines.
// sse_starlette (the server side here) terminates frames with \r\n\r\n, not \n\n —
// matching only \n\n silently never splits anything, since \r sits between the two
// \n's; the buffer just grows forever with zero events parsed. Match either.
export function parseSSEFrames(buffer: string): { events: AgentEvent[]; remaining: string } {
  const frames = buffer.split(/\r?\n\r?\n/);
  const remaining = frames.pop() ?? "";
  const events: AgentEvent[] = [];
  for (const frame of frames) {
    const dataLine = frame.split(/\r?\n/).find(l => l.startsWith("data:"));
    if (dataLine) {
      try {
        events.push(JSON.parse(dataLine.slice(5).trim()) as AgentEvent);
      } catch {
        // malformed frame — skip
      }
    }
  }
  return { events, remaining };
}
