import type { EntityGraphStatus } from "@/features/knowledge-bases";
import type { StrategyName } from "@/features/strategies";
import type { ContenderIndexChoice } from "./contender-index";

export const ENTITY_GRAPH_STRATEGY: StrategyName = "entity_graph";
// Mirrors EntityGraphParameters.fact_filter of ragson_sdk.strategies.schemas.
export const FACT_FILTER_PARAMETER = "fact_filter";

const ENTITY_GRAPH_PROBLEMS: Record<EntityGraphStatus, string | null> = {
	ready: null,
	not_built: "This index has no entity graph",
	extracting: "The entity graph of this index is not complete",
	building: "The entity graph of this index is building",
	out_of_date: "The entity graph of this index is out of date",
	failed: "The entity graph build of this index failed",
};

/** Why this index can not serve the architecture; null when it can. */
export function entityGraphProblem(
	strategy: StrategyName,
	index: Pick<ContenderIndexChoice, "entityGraphStatus"> | null,
): string | null {
	if (strategy !== ENTITY_GRAPH_STRATEGY) return null;
	if (index === null) return "Choose an index first";
	return ENTITY_GRAPH_PROBLEMS[index.entityGraphStatus];
}

/** The other indexes that can serve the architecture, so the user can switch to one. */
export const indexesWithEntityGraph = (
	choices: readonly ContenderIndexChoice[],
	current: ContenderIndexChoice | null,
): ContenderIndexChoice[] =>
	choices.filter(
		(choice) =>
			choice.entityGraphStatus === "ready" && choice.value !== current?.value,
	);
