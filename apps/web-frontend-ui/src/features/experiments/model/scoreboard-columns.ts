import type { StoredEvaluator } from "@/features/evaluators";
import {
	formatCost,
	formatInt,
	formatPercent,
	formatScore,
	formatSeconds,
} from "@/shared/lib/format";
import {
	CoinsIcon,
	DocumentIcon,
	type IconComponent,
	MessageSquareIcon,
	ScaleIcon,
	ShieldCheckIcon,
} from "@/shared/ui/icons";
import { customScoreboardGroup } from "./custom-metrics";
import type {
	MetricSummary,
	ScorecardMetric,
	StrategyScorecard,
} from "./experiment-types";

export type ScoreDirection = "higher" | "lower";
export type ScoreFormat = "percent" | "score" | "count" | "seconds" | "cost";
type SummaryStatistic = "mean" | "percentile_90";

export interface ScoreboardColumn {
	id: string;
	metric: ScorecardMetric;
	label: string;
	description: string;
	direction: ScoreDirection;
	format: ScoreFormat;
	statistic: SummaryStatistic;
}

export interface ScoreboardGroup {
	id: string;
	label: string;
	icon: IconComponent;
	columns: readonly ScoreboardColumn[];
}

const column = (
	metric: ScorecardMetric,
	label: string,
	description: string,
	direction: ScoreDirection,
	format: ScoreFormat,
	statistic: SummaryStatistic = "mean",
): ScoreboardColumn => ({
	id: statistic === "mean" ? metric : `${metric}:${statistic}`,
	metric,
	label,
	description,
	direction,
	format,
	statistic,
});

const JUDGE_GROUP_ID = "judge";

export const SCOREBOARD_GROUPS: readonly ScoreboardGroup[] = [
	{
		id: JUDGE_GROUP_ID,
		label: "Judge",
		icon: ScaleIcon,
		columns: [
			column(
				"correctness_probability",
				"Correct",
				"The judge finds the answer correct.",
				"higher",
				"percent",
			),
			column(
				"answer_completeness",
				"Complete",
				"The answer has every key fact of the expected answer.",
				"higher",
				"percent",
			),
			column(
				"context_faithfulness",
				"Faithful",
				"The passages support every claim of the answer.",
				"higher",
				"percent",
			),
			column(
				"question_relevance",
				"Relevant",
				"The answer responds to the question.",
				"higher",
				"percent",
			),
		],
	},
	{
		id: "answer",
		label: "Answer",
		icon: MessageSquareIcon,
		columns: [
			column(
				"rouge_l_f1",
				"ROUGE-L",
				"Longest common word sequence with the expected answer, as F1.",
				"higher",
				"score",
			),
			column(
				"token_recall",
				"Token recall",
				"Share of the expected content words found in the answer.",
				"higher",
				"percent",
			),
			column(
				"sentence_support",
				"Sentence support",
				"Share of answer sentences that overlap a passage.",
				"higher",
				"percent",
			),
		],
	},
	{
		id: "retrieval",
		label: "Retrieval",
		icon: DocumentIcon,
		columns: [
			column(
				"hit_rate_at_k",
				"Hit@k",
				"An expected source is among the sources sent to the model.",
				"higher",
				"percent",
			),
			column(
				"precision_at_k",
				"Precision@k",
				"Share of the sources sent that are expected.",
				"higher",
				"percent",
			),
			column(
				"source_recall",
				"Source recall",
				"Share of the expected sources that were retrieved.",
				"higher",
				"percent",
			),
			column(
				"mean_reciprocal_rank",
				"MRR",
				"One over the rank of the first expected source.",
				"higher",
				"score",
			),
			column(
				"normalized_discounted_cumulative_gain",
				"nDCG",
				"Rank quality of the expected sources.",
				"higher",
				"score",
			),
		],
	},
	{
		id: "grounding",
		label: "Grounding",
		icon: ShieldCheckIcon,
		columns: [
			column(
				"gate_pass_rate",
				"Passed checks",
				"Share of answers that passed every grounding check.",
				"higher",
				"percent",
			),
			column(
				"unsupported_figure_count",
				"Unsupported figures",
				"Numbers and names in the answer that no passage has.",
				"lower",
				"count",
			),
			column(
				"hallucinated_character_fraction",
				"Hallucinated",
				"Share of answer characters the detector flags.",
				"lower",
				"percent",
			),
		],
	},
	{
		id: "cost",
		label: "Cost",
		icon: CoinsIcon,
		columns: [
			column(
				"latency_ms",
				"Latency",
				"Mean time per answer.",
				"lower",
				"seconds",
			),
			column(
				"latency_ms",
				"Latency p90",
				"Nine answers in ten finish within this time.",
				"lower",
				"seconds",
				"percentile_90",
			),
			column(
				"total_tokens",
				"Tokens",
				"Mean prompt and completion tokens per answer.",
				"lower",
				"count",
			),
			column(
				"cost_usd",
				"Cost",
				"Mean pipeline cost per answer, without the judge.",
				"lower",
				"cost",
			),
		],
	},
];

export const MEAN_COLUMNS: readonly ScoreboardColumn[] =
	SCOREBOARD_GROUPS.flatMap((group) => group.columns).filter(
		(scoreColumn) => scoreColumn.statistic === "mean",
	);

const UNIT_INTERVAL_FORMATS: ReadonlySet<ScoreFormat> = new Set([
	"percent",
	"score",
]);

/** A meter only fits a value in [0, 1]; counts, times and costs have no fixed scale. */
export const isUnitInterval = (scoreColumn: ScoreboardColumn) =>
	UNIT_INTERVAL_FORMATS.has(scoreColumn.format);

export function columnValue(
	scoreColumn: ScoreboardColumn,
	summary: MetricSummary | undefined,
): number | null {
	if (!summary) return null;
	return scoreColumn.statistic === "mean"
		? summary.mean
		: (summary.percentile_90 ?? null);
}

export const summaryOf = (
	scoreColumn: ScoreboardColumn,
	scorecard: StrategyScorecard,
) => scorecard.metrics[scoreColumn.metric];

export function formatColumnValue(
	scoreColumn: Pick<ScoreboardColumn, "format">,
	value: number,
): string {
	if (scoreColumn.format === "percent") return formatPercent(value);
	if (scoreColumn.format === "score") return formatScore(value);
	if (scoreColumn.format === "seconds") return formatSeconds(value);
	if (scoreColumn.format === "cost") return formatCost(value);
	return formatInt(value);
}

export interface ContenderValue {
	contenderId: string;
	value: number;
}

export function soleBestOf(
	values: readonly ContenderValue[],
	direction: ScoreDirection,
): string | null {
	if (values.length < 2) return null;
	const sign = direction === "higher" ? 1 : -1;
	const bestValue = Math.max(...values.map((entry) => sign * entry.value));
	const best = values.filter((entry) => sign * entry.value === bestValue);
	return best.length === 1 ? best[0].contenderId : null;
}

export function bestContenderOf(
	scoreColumn: ScoreboardColumn,
	scorecards: readonly StrategyScorecard[],
): string | null {
	const values = scorecards.flatMap((scorecard) => {
		const value = columnValue(scoreColumn, summaryOf(scoreColumn, scorecard));
		return value === null
			? []
			: [{ contenderId: scorecard.contender_id, value }];
	});
	return soleBestOf(values, scoreColumn.direction);
}

const scoredMetricsOf = (scorecards: readonly StrategyScorecard[]) => [
	...new Set(scorecards.flatMap((scorecard) => Object.keys(scorecard.metrics))),
];

/** The groups with a value, and the Evaluators group of an experiment that has one, after Judge. */
export function visibleGroups(
	scorecards: readonly StrategyScorecard[],
	evaluators: readonly StoredEvaluator[] = [],
): ScoreboardGroup[] {
	const customGroup = customScoreboardGroup(
		evaluators,
		scoredMetricsOf(scorecards),
	);
	const groups = customGroup
		? SCOREBOARD_GROUPS.flatMap((group) =>
				group.id === JUDGE_GROUP_ID ? [group, customGroup] : [group],
			)
		: SCOREBOARD_GROUPS;
	return groups
		.map((group) => ({
			...group,
			columns: group.columns.filter((scoreColumn) =>
				scorecards.some(
					(scorecard) =>
						columnValue(scoreColumn, summaryOf(scoreColumn, scorecard)) !==
						null,
				),
			),
		}))
		.filter((group) => group.columns.length > 0);
}
