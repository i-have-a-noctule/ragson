import type { McpSummary } from "./host-connection";

/** Active: a call in the last 15 minutes. Seen: a known agent without a recent call. */
export type CodingAgentPresence = "active" | "seen" | "none";

export function codingAgentPresenceOf(
	summary: Pick<McpSummary, "activeHosts" | "knownHosts">,
): CodingAgentPresence {
	if (summary.activeHosts > 0) return "active";
	return summary.knownHosts > 0 ? "seen" : "none";
}
