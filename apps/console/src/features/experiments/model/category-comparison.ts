import type { StoredEvaluator } from "@/features/evaluators";
import { customScoreboardGroup } from "./custom-metrics";
import type {
	Experiment,
	ExperimentReport,
	ScorecardMetric,
} from "./experiment-types";
import { scoringRuleOf } from "./run-quality";
import {
	MEAN_COLUMNS,
	type ScoreboardColumn,
	soleBestOf,
} from "./scoreboard-columns";

export type CategoryExperiment = Pick<
	Experiment,
	"contenders" | "cases" | "scorecards"
>;

/** The metric that decides the verdict: Correct, or Passed checks when no judge scored the answers. */
export const defaultCategoryMetricOf = (
	experiment: Pick<Experiment, "correctness_judge_configured">,
): ScorecardMetric =>
	scoringRuleOf(experiment) === "judge"
		? "correctness_probability"
		: "gate_pass_rate";

export const CATEGORY_METRIC_COLUMNS = MEAN_COLUMNS;

/** One column per evaluator of the experiment, offered after the scoreboard metrics. */
export const categoryEvaluatorColumns = (
	evaluators: readonly StoredEvaluator[],
): readonly ScoreboardColumn[] =>
	customScoreboardGroup(evaluators, [])?.columns ?? [];

export const categoryMetricColumn = (
	metric: string | undefined,
	defaultMetric: ScorecardMetric,
	evaluatorColumns: readonly ScoreboardColumn[] = [],
): ScoreboardColumn => {
	const offeredColumns = [...CATEGORY_METRIC_COLUMNS, ...evaluatorColumns];
	const columnFor = (wanted: string | undefined) =>
		offeredColumns.find((scoreColumn) => scoreColumn.metric === wanted);
	return (
		columnFor(metric) ?? columnFor(defaultMetric) ?? CATEGORY_METRIC_COLUMNS[0]
	);
};

export interface CategoryRow {
	category: string;
	cells: Record<string, number | null>;
}

export function categoriesOf(experiment: Pick<Experiment, "cases">): string[] {
	const categories = new Set(
		experiment.cases.flatMap((caseResult) =>
			caseResult.category ? [caseResult.category] : [],
		),
	);
	return [...categories].sort();
}

export function categoryMatrix(
	experiment: CategoryExperiment,
	metric: string,
): CategoryRow[] {
	return categoriesOf(experiment).map((category) => ({
		category,
		cells: Object.fromEntries(
			experiment.contenders.map((contender) => {
				const scorecard = experiment.scorecards?.find(
					(candidate) => candidate.contender_id === contender.contender_id,
				);
				const summary = scorecard?.by_category?.[category]?.[metric];
				return [contender.contender_id, summary?.mean ?? null];
			}),
		),
	}));
}

export const categoryWinRates = (
	report: Pick<ExperimentReport, "category_win_rates">,
): CategoryRow[] =>
	report.category_win_rates.map(({ category, win_rates }) => ({
		category,
		cells: win_rates,
	}));

export const bestInRow = (
	row: CategoryRow,
	direction: ScoreboardColumn["direction"],
) =>
	soleBestOf(
		Object.entries(row.cells).flatMap(([contenderId, value]) =>
			value === null ? [] : [{ contenderId, value }],
		),
		direction,
	);
