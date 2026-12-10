import { formatScore } from "@/shared/lib/format";
import {
	formatColumnValue,
	MEAN_COLUMNS,
	type ScoreFormat,
} from "./scoreboard-columns";

interface MetricDisplay {
	label: string;
	format: ScoreFormat;
}

const METRICS_OUTSIDE_THE_SCOREBOARD = {
	citations_outside_context_count: {
		label: "Citations outside context",
		format: "count",
	},
	question_context_similarity: {
		label: "Question-context similarity",
		format: "score",
	},
	over_refusal: { label: "Over-refusal", format: "score" },
	cross_strategy_agreement: { label: "Agreement with others", format: "score" },
	tool_call_count: { label: "Tool calls", format: "count" },
	duplicate_search_count: { label: "Duplicate searches", format: "count" },
	evidence_path_score: { label: "Evidence path", format: "score" },
} as const satisfies Record<string, MetricDisplay>;

export type MetricOutsideTheScoreboard =
	keyof typeof METRICS_OUTSIDE_THE_SCOREBOARD;

export const METRICS_OUTSIDE_THE_SCOREBOARD_ORDER = Object.keys(
	METRICS_OUTSIDE_THE_SCOREBOARD,
);

const METRIC_DISPLAYS = new Map<string, MetricDisplay>([
	...Object.entries(METRICS_OUTSIDE_THE_SCOREBOARD),
	...MEAN_COLUMNS.map((scoreColumn): [string, MetricDisplay] => [
		scoreColumn.metric,
		scoreColumn,
	]),
]);

export const metricLabelOf = (metric: string) =>
	METRIC_DISPLAYS.get(metric)?.label ?? metric;

export function formatMetricValue(metric: string, value: number): string {
	const display = METRIC_DISPLAYS.get(metric);
	return display ? formatColumnValue(display, value) : formatScore(value);
}
