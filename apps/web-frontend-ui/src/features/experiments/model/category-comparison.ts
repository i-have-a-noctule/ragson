import type { Experiment } from "./experiment-types";

import { SCOREBOARD_GROUPS, type ScoreboardColumn } from "./scoreboard-columns";
import { type ScoringRule, standings, type TieBreak } from "./tournament";

export type CategoryExperiment = Pick<
	Experiment,
	"contenders" | "cases" | "scorecards"
>;

export const DEFAULT_CATEGORY_METRIC = "correctness_probability";

/** The scoreboard columns a category can be compared on: every mean, no tail statistic. */
export const CATEGORY_METRIC_COLUMNS: readonly ScoreboardColumn[] =
	SCOREBOARD_GROUPS.flatMap((group) => group.columns).filter(
		(scoreColumn) => scoreColumn.statistic === "mean",
	);

const categoryColumnOf = (metric: string) =>
	CATEGORY_METRIC_COLUMNS.find((scoreColumn) => scoreColumn.metric === metric);

/** The column of the metric in `?metric=`, or correctness when the metric is unknown. */
export const categoryMetricColumn = (
	metric: string | undefined,
): ScoreboardColumn =>
	categoryColumnOf(metric ?? DEFAULT_CATEGORY_METRIC) ??
	CATEGORY_METRIC_COLUMNS[0];

export interface CategoryRow {
	category: string;
	/** The value of each contender, by contender id; null when it has no scored answer there. */
	cells: Record<string, number | null>;
}

/** The categories of the testset, in name order. */
export function categoriesOf(experiment: Pick<Experiment, "cases">): string[] {
	const categories = new Set(
		experiment.cases.flatMap((caseResult) =>
			caseResult.category ? [caseResult.category] : [],
		),
	);
	return [...categories].sort();
}

/** The mean of one scorecard metric per category and contender. */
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

/** The average win rate of each contender per category, from the duels on that category only. */
export function categoryWinRates(
	experiment: CategoryExperiment,
	tieBreak: TieBreak,
	rule: ScoringRule,
): CategoryRow[] {
	return categoriesOf(experiment).map((category) => {
		const categoryCases = experiment.cases.filter(
			(caseResult) => caseResult.category === category,
		);
		const ranking = standings(
			experiment.contenders,
			categoryCases,
			tieBreak,
			rule,
		);
		return {
			category,
			cells: Object.fromEntries(
				ranking.map((standing) => [
					standing.contender.contender_id,
					standing.averageWinRate,
				]),
			),
		};
	});
}

/** The contender with the best value in a row, or null when fewer than two have one. */
export function bestInRow(
	row: CategoryRow,
	direction: ScoreboardColumn["direction"],
): string | null {
	const valued = Object.entries(row.cells).flatMap(([contenderId, value]) =>
		value === null ? [] : [{ contenderId, value }],
	);
	if (valued.length < 2) return null;
	const sign = direction === "higher" ? 1 : -1;
	return valued.reduce((best, candidate) =>
		sign * candidate.value > sign * best.value ? candidate : best,
	).contenderId;
}
