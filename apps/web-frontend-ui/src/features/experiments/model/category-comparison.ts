import type { StoredEvaluator } from "@/features/evaluators";
import { customScoreboardGroup } from "./custom-metrics";
import type { Experiment, ExperimentReport } from "./experiment-types";

import {
	MEAN_COLUMNS,
	type ScoreboardColumn,
	soleBestOf,
} from "./scoreboard-columns";

export type CategoryExperiment = Pick<
	Experiment,
	"contenders" | "cases" | "scorecards"
>;

export const DEFAULT_CATEGORY_METRIC = "correctness_probability";

export const CATEGORY_METRIC_COLUMNS = MEAN_COLUMNS;

/** One column per evaluator of the experiment, offered after the scoreboard metrics. */
export const categoryEvaluatorColumns = (
	evaluators: readonly StoredEvaluator[],
): readonly ScoreboardColumn[] =>
	customScoreboardGroup(evaluators, [])?.columns ?? [];

export const categoryMetricColumn = (
	metric: string | undefined,
	evaluatorColumns: readonly ScoreboardColumn[] = [],
): ScoreboardColumn =>
	[...CATEGORY_METRIC_COLUMNS, ...evaluatorColumns].find(
		(scoreColumn) => scoreColumn.metric === (metric ?? DEFAULT_CATEGORY_METRIC),
	) ?? CATEGORY_METRIC_COLUMNS[0];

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
