import { pipelineStagesOf } from "./pipeline-stages";
import type {
	ParameterValue,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from "./strategy-types";

const SINGLE_REPEAT = 1;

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

export function modelCallsOf(
	catalog: StrategyParameterCatalog,
	values: ParameterValues,
): ModelCallPlan {
	const calls: ModelCall[] = [];
	let total = 0;
	let isUpperBound = false;
	for (const stage of pipelineStagesOf(catalog)) {
		if (!stage.model_call) continue;
		const count = repeatCountOf(stage.model_call.repeats_parameter, values);
		if (stage.model_call.role !== "once") isUpperBound = true;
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
