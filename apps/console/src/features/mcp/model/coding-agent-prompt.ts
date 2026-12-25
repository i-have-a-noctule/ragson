/** The actions of the ragson skill of apps/cli. A prompt names the skill and its action, never a
file: an agent loads a skill by its name. */
export type RagsonSkillAction =
	| "build-knowledge-base"
	| "build-index"
	| "build-entity-graph"
	| "make-testset"
	| "write-evaluator"
	| "compare-configurations"
	| "read-experiment-result";

/** The actions that a create flow of the console hands to a coding agent. */
export type CodingAgentAction = Exclude<
	RagsonSkillAction,
	"compare-configurations" | "read-experiment-result"
>;

const SKILL_ACTION_GOALS: Record<RagsonSkillAction, string> = {
	"build-knowledge-base": "build a knowledge base",
	"build-index": "build an index",
	"build-entity-graph": "build an entity graph",
	"make-testset": "make a test set",
	"write-evaluator": "write an evaluator",
	"compare-configurations": "compare configurations",
	"read-experiment-result": "read an experiment result",
};

export const ragsonSkillLine = (action: RagsonSkillAction): string =>
	`Use the ragson skill to ${SKILL_ACTION_GOALS[action]} (its ${action} action).`;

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

// One line for each fact, so a name can never add an instruction of its own to the prompt.
const singleLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** One wording for every create flow: the skill action, the given facts and the open decisions. */
export function codingAgentPrompt({
	action,
	facts,
	openDecisions,
}: CodingAgentRequest): string {
	const lines = ["Use the ragson MCP server.", ragsonSkillLine(action)];
	if (facts.length > 0) {
		lines.push(
			"",
			"I already chose these in the console. Confirm them with me, do not change them:",
			...facts.map((fact) => `- ${fact.label}: ${singleLine(fact.value)}`),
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
