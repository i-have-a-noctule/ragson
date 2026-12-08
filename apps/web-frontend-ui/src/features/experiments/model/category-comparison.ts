import type { Experiment } from "./experiment-types";

import {
	MEAN_COLUMNS,
	type ScoreboardColumn,
	soleBestOf,
} from "./scoreboard-columns";
import { type ScoringRule, standings, type TieBreak } from "./tournament";

export type CategoryExperiment = Pick<
	Experiment,
	"contenders" | "cases" | "scorecards"
>;

export const DEFAULT_CATEGORY_METRIC = "correctness_probability";

export const CATEGORY_METRIC_COLUMNS = MEAN_COLUMNS;

const categoryColumnOf = (metric: string) =>
	CATEGORY_METRIC_COLUMNS.find((scoreColumn) => scoreColumn.metric === metric);

export const categoryMetricColumn = (
	metric: string | undefined,
): ScoreboardColumn =>
	categoryColumnOf(metric ?? DEFAULT_CATEGORY_METRIC) ??
	CATEGORY_METRIC_COLUMNS[0];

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
