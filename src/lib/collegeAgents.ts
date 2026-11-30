import { useSyncExternalStore } from "react";
import { LIVE_AGENTS } from "../data/agents";
import type { Agent } from "../types";

/** The agents the signed-in student's college lets them use (null: every
 * agent, or not in a college). Set from /organizations/me; the gateway
 * refuses the others anyway, this only keeps them out of sight. */
let enabled: string[] | null = null;
const listeners = new Set<() => void>();

export function setCollegeAgents(next: string[] | null | undefined): void {
  const value = next && next.length ? [...next] : null;
  if (JSON.stringify(value) === JSON.stringify(enabled)) return;
  enabled = value;
  listeners.forEach((listener) => listener());
}

export function visibleAgents(list: Agent[] = LIVE_AGENTS): Agent[] {
  if (!enabled) return list;
  const allowed = new Set(enabled);
  return list.filter((agent) => !agent.backendAgentName || allowed.has(agent.backendAgentName));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** LIVE_AGENTS without the ones the student's college turned off; re-renders when that changes. */
export function useVisibleAgents(): Agent[] {
  const key = useSyncExternalStore(subscribe, () => (enabled ? enabled.join(",") : ""));
  return key ? visibleAgents() : LIVE_AGENTS;
}
