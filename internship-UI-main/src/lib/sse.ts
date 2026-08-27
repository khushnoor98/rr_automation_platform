import type { AgentEvent } from "./agentTypes";

// Pure SSE frame parser — split on blank lines, extract data: lines
export function parseSSEFrames(buffer: string): { events: AgentEvent[]; remaining: string } {
  const frames = buffer.split("\n\n");
  const remaining = frames.pop() ?? "";
  const events: AgentEvent[] = [];
  for (const frame of frames) {
    const dataLine = frame.split("\n").find(l => l.startsWith("data:"));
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
