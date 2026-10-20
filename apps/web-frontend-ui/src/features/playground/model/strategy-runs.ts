import { isStrategyName, strategyInfo } from "@/features/strategies";
import type {
	FinishedRun,
	RAGResult,
	RunFocus,
	RunView,
	StrategyName,
	StrategyRun,
} from "./playground-types";

const RUN_KEY_SEPARATOR = "::";

export const runKeyFor = (strategy: StrategyName, indexId: string) =>
	`${strategy}${RUN_KEY_SEPARATOR}${indexId}`;

export const runKeyOf = (run: StrategyRun) =>
	runKeyFor(run.strategy, run.index_id);

export function parseRunKey(runKey: string): RunFocus | null {
	const [strategy, indexId] = runKey.split(RUN_KEY_SEPARATOR);
	return isStrategyName(strategy) && indexId !== undefined
		? { strategy, indexId }
		: null;
}

export const comparesIndexes = (view: RunView) => view.indexIds.length > 1;

function plannedRuns(view: RunView): StrategyRun[] {
	return view.strategies.flatMap((strategy) =>
		view.indexIds.map((indexId) => ({
			strategy,
			index_id: indexId,
			status: "pending" as const,
			result: null,
			error: null,
			evaluation: null,
			evaluation_error: null,
		})),
	);
}

export function playgroundRuns(view: RunView): StrategyRun[] {
	return view.snapshot?.runs ?? plannedRuns(view);
}

export const hasResult = (run: StrategyRun): run is FinishedRun =>
	run.result != null;

export function finishedResults(view: RunView): RAGResult[] {
	return playgroundRuns(view)
		.filter(hasResult)
		.map((run) => run.result);
}

export function findRun(
	view: RunView,
	focus: RunFocus,
): StrategyRun | undefined {
	return playgroundRuns(view).find(
		(run) => run.strategy === focus.strategy && run.index_id === focus.indexId,
	);
}

export function runTitle(
	view: RunView,
	strategy: StrategyName,
	indexId: string,
): string {
	const strategyLabel = strategyInfo(strategy).label;
	return comparesIndexes(view)
		? `${strategyLabel} · ${indexId}`
		: strategyLabel;
}

export const resultTitle = (view: RunView, result: RAGResult) =>
	runTitle(view, result.strategy, result.index_id);
