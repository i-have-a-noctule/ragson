import { formatInt, formatSeconds } from "@/shared/lib/format";
import type {
	Metric,
	PassageUsage,
	RAGResult,
	RunView,
	ScoreboardColumn,
	SortState,
	StrategyRun,
} from "./playground-types";
import { hasResult, runKeyFor } from "./strategy-runs";

export const MIN_RESULTS_TO_HIGHLIGHT_LOWEST = 2;
const PERCENT = 100;

export const METRICS: Metric[] = [
	{
		key: "latency",
		label: "Latency",
		measure: (result) => result.latency_ms,
		format: formatSeconds,
		markLowest: true,
	},
	{
		key: "total_tokens",
		label: "Total tokens",
		measure: (result) =>
			result.token_usage.prompt_tokens + result.token_usage.completion_tokens,
		format: formatInt,
		markLowest: true,
	},
	{
		key: "prompt_tokens",
		label: "Prompt tokens",
		measure: (result) => result.token_usage.prompt_tokens,
		format: formatInt,
		markLowest: true,
	},
	{
		key: "completion_tokens",
		label: "Completion tokens",
		measure: (result) => result.token_usage.completion_tokens,
		format: formatInt,
		markLowest: true,
	},
	{
		key: "model_calls",
		label: "Model calls",
		measure: (result) => result.token_usage.model_calls,
		format: formatInt,
		markLowest: true,
	},
	{
		key: "passages",
		label: "Passages",
		measure: (result) => result.chunks.length,
		format: formatInt,
		markLowest: false,
	},
];

const METRICS_BY_KEY = new Map(METRICS.map((metric) => [metric.key, metric]));

export const totalTokens = (result: RAGResult) =>
	result.token_usage.prompt_tokens + result.token_usage.completion_tokens;

export const distinctConcepts = (result: RAGResult) =>
	new Set(result.chunks.map((chunk) => chunk.concept_path)).size;

export const sharePercentOf = (milliseconds: number, result: RAGResult) =>
	result.latency_ms > 0 ? (milliseconds / result.latency_ms) * PERCENT : 0;

export const percentOf = (measurement: number, maximum: number) =>
	maximum > 0 ? (measurement / maximum) * PERCENT : 0;

export function sortRuns(runs: StrategyRun[], sort: SortState): StrategyRun[] {
	if (sort.key === "order")
		return sort.direction === "asc" ? runs : [...runs].reverse();
	const metric = METRICS_BY_KEY.get(sort.key);
	if (!metric) return runs;
	const directionSign = sort.direction === "asc" ? 1 : -1;
	const finishedRuns = runs.filter(hasResult);
	const unfinishedRuns = runs.filter((run) => !hasResult(run));
	finishedRuns.sort(
		(first, second) =>
			directionSign *
			(metric.measure(first.result) - metric.measure(second.result)),
	);
	return [...finishedRuns, ...unfinishedRuns];
}

export function nextSort(sort: SortState, key: SortState["key"]): SortState {
	if (sort.key !== key) return { key, direction: "asc" };
	return { key, direction: sort.direction === "asc" ? "desc" : "asc" };
}

export function buildScoreboardColumn(
	metric: Metric,
	results: RAGResult[],
): ScoreboardColumn {
	const comparableMeasurements = results.map(metric.measure);
	const lowest = Math.min(...comparableMeasurements);
	const hasEnoughToCompare =
		comparableMeasurements.length >= MIN_RESULTS_TO_HIGHLIGHT_LOWEST;
	const hasDistinctLowest = comparableMeasurements.some(
		(measurement) => measurement !== lowest,
	);
	return {
		metric,
		maximum: Math.max(0, ...results.map(metric.measure)),
		lowest,
		highlightsLowest:
			metric.markLowest && hasEnoughToCompare && hasDistinctLowest,
	};
}

export function collectPassageUsage(results: RAGResult[]): PassageUsage[] {
	const usageByPassage = new Map<string, PassageUsage>();
	for (const result of results) {
		const runKey = runKeyFor(result.strategy, result.index_id);
		for (const [position, chunk] of result.chunks.entries()) {
			const passageKey = `${result.index_id}|${chunk.chunk_id}`;
			const usage = usageByPassage.get(passageKey) ?? {
				passageKey,
				conceptPath: chunk.concept_path,
				label: chunk.heading_path ?? chunk.concept.title ?? null,
				indexId: result.index_id,
				ranksByRunKey: new Map(),
			};
			usage.ranksByRunKey.set(runKey, position + 1);
			usageByPassage.set(passageKey, usage);
		}
	}
	return [...usageByPassage.values()];
}

export const runsOnIndex = (results: RAGResult[], indexId: string) =>
	results.filter((result) => result.index_id === indexId).length;

function meanRank(ranksByRunKey: Map<string, number>): number {
	const rankTotal = [...ranksByRunKey.values()].reduce(
		(runningTotal, rank) => runningTotal + rank,
		0,
	);
	return rankTotal / ranksByRunKey.size;
}

export function compareByUsageThenRank(
	first: PassageUsage,
	second: PassageUsage,
): number {
	return (
		second.ranksByRunKey.size - first.ranksByRunKey.size ||
		meanRank(first.ranksByRunKey) - meanRank(second.ranksByRunKey) ||
		first.conceptPath.localeCompare(second.conceptPath)
	);
}

export function resultsByIndex(
	view: RunView,
	results: RAGResult[],
): RAGResult[] {
	return view.indexIds.flatMap((indexId) =>
		results.filter((result) => result.index_id === indexId),
	);
}

export function lowestBy(
	results: RAGResult[],
	measure: (result: RAGResult) => number,
): RAGResult | undefined {
	return results.reduce<RAGResult | undefined>(
		(best, result) =>
			best === undefined || measure(result) < measure(best) ? result : best,
		undefined,
	);
}

export const fastestLatency = (latencies: number[]) =>
	latencies.length >= MIN_RESULTS_TO_HIGHLIGHT_LOWEST
		? Math.min(...latencies)
		: Number.NaN;
