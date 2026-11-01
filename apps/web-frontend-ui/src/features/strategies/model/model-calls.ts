import { STRATEGY_PIPELINES } from "./pipeline-stages";
import type {
	ParameterValue,
	StrategyName,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from "./strategy-types";

const AGENT_TURNS_PARAMETER = "max_iterations";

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

export function modelCallsOf(
	strategy: StrategyName,
	values: ParameterValues,
): ModelCallPlan {
	const agentTurns = Number(values[AGENT_TURNS_PARAMETER] ?? 1);
	const calls: ModelCall[] = [];
	let total = 0;
	let isUpperBound = false;
	for (const stage of STRATEGY_PIPELINES[strategy].flat()) {
		if (!stage.modelCall) continue;
		const count = stage.modelCall.role === "per-turn" ? agentTurns : 1;
		if (stage.modelCall.role !== "once") isUpperBound = true;
		calls.push({
			stageId: stage.id,
			stageLabel: stage.label,
			badge: badgeFor(total + 1, count),
			does: stage.modelCall.does,
		});
		total += count;
	}
	return { total, isUpperBound, calls };
}

export const callCountText = (plan: ModelCallPlan) =>
	`${plan.isUpperBound ? "up to " : ""}${plan.total} ${plan.total === 1 ? "call" : "calls"}`;
