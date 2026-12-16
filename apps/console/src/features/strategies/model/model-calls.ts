import { ANSWER_STAGE_ID, pipelineStagesOf } from "./pipeline-stages";
import type {
	ParameterValue,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from "./strategy-types";

const SINGLE_REPEAT = 1;
const FINAL_ANSWER_CALLS = 1;
const SEARCH_TOOL_DELIVERY = "search_tool";
// Mirrors FACT_FILTER of the entity_graph strategy in ragson_sdk: its switch turns the call off.
const FACT_FILTER_STAGE_ID = "fact_filter";

export interface ModelCall {
	stageId: string;
	stageLabel: string;
	badge: string;
	does: string;
}

export interface ModelCallPlan {
	total: number;
	isUpperBound: boolean;
	calls: ModelCall[];
}

export type ParameterValues = Readonly<Record<string, ParameterValue>>;

export function effectiveValuesOf(
	catalog: StrategyParameterCatalog,
	overrides: StrategyParameterOverrides,
): ParameterValues {
	const strategyOverrides = overrides[catalog.strategy] ?? {};
	return Object.fromEntries(
		catalog.parameters.map((spec) => [
			spec.name,
			strategyOverrides[spec.name] ?? spec.default,
		]),
	);
}

const badgeFor = (first: number, count: number) =>
	count === 1 ? `call ${first}` : `calls ${first}-${first + count - 1}`;

const repeatCountOf = (
	repeatsParameter: string | null | undefined,
	values: ParameterValues,
) =>
	repeatsParameter
		? Number(values[repeatsParameter] ?? SINGLE_REPEAT)
		: SINGLE_REPEAT;

/**
 * How many times the pipeline before the answer runs for one question: once, or once per search
 * when the answer model searches with it as a tool.
 */
export const searchRunsOf = (values: ParameterValues): number =>
	values.context_delivery === SEARCH_TOOL_DELIVERY
		? Number(values.max_searches ?? SINGLE_REPEAT)
		: SINGLE_REPEAT;

/** In tool mode the answer model calls once per search, then once more to answer. */
const callsOfStage = (
	stageId: string,
	repeatsParameter: string | null | undefined,
	values: ParameterValues,
): number => {
	const searchRuns = searchRunsOf(values);
	if (stageId === ANSWER_STAGE_ID && searchRuns !== SINGLE_REPEAT)
		return searchRuns + FINAL_ANSWER_CALLS;
	return repeatCountOf(repeatsParameter, values) * searchRuns;
};

export function modelCallsOf(
	catalog: StrategyParameterCatalog,
	values: ParameterValues,
): ModelCallPlan {
	const calls: ModelCall[] = [];
	let total = 0;
	let isUpperBound = false;
	for (const stage of pipelineStagesOf(catalog)) {
		const isOffFactFilter =
			stage.id === FACT_FILTER_STAGE_ID && values.fact_filter === false;
		if (!stage.model_call || isOffFactFilter) continue;
		const count = callsOfStage(
			stage.id,
			stage.model_call.repeats_parameter,
			values,
		);
		if (
			stage.model_call.role !== "once" ||
			searchRunsOf(values) > SINGLE_REPEAT
		)
			isUpperBound = true;
		calls.push({
			stageId: stage.id,
			stageLabel: stage.label,
			badge: badgeFor(total + 1, count),
			does: stage.model_call.does,
		});
		total += count;
	}
	return { total, isUpperBound, calls };
}

export const callCountText = (plan: ModelCallPlan) =>
	`${plan.isUpperBound ? "up to " : ""}${plan.total} ${plan.total === 1 ? "call" : "calls"}`;
