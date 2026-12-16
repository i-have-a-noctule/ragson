/** The action files of the ragson skill of apps/cli (skills/ragson/actions/<action>.md). */
export type CodingAgentAction =
	| "build-knowledge-base"
	| "build-index"
	| "build-entity-graph"
	| "make-testset"
	| "write-evaluator";

/** A choice the user already made in the console, which the agent confirms and keeps. */
export interface CodingAgentFact {
	label: string;
	value: string;
}

export interface CodingAgentRequest {
	action: CodingAgentAction;
	facts: readonly CodingAgentFact[];
	openDecisions: readonly string[];
}

/** One wording for every create flow: the skill action, the given facts and the open decisions. */
export function codingAgentPrompt({
	action,
	facts,
	openDecisions,
}: CodingAgentRequest): string {
	const lines = [
		"Use the ragson MCP server.",
		`Read the ragson skill (skill://ragson/SKILL.md), then follow actions/${action}.md.`,
	];
	if (facts.length > 0) {
		lines.push(
			"",
			"I already chose these in the console. Confirm them with me, do not change them:",
			...facts.map((fact) => `- ${fact.label}: ${fact.value}`),
		);
	}
	if (openDecisions.length > 0) {
		lines.push(
			"",
			"Ask me these decisions with your native question tool before you start:",
			...openDecisions.map((decision) => `- ${decision}`),
		);
	}
	lines.push("", "Give me the console link that each tool returns.");
	return lines.join("\n");
}
