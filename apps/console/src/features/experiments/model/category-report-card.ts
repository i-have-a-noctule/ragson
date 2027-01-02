import {
	CATEGORY_METRIC_COLUMNS,
	type CategoryRow,
	categoriesOf,
	categoryEvaluatorColumns,
	categoryMatrix,
	categoryWinRates,
} from "./category-comparison";
import { evaluatorsOf } from "./custom-metrics";
import { estimatedContendersOf } from "./estimated-cost";
import type {
	Experiment,
	ExperimentReport,
	ScoringRule,
	TieBreak,
} from "./experiment-types";
import { type QuestionRow, questionRows } from "./question-inspector";
import { scoringRuleOf } from "./run-quality";
import {
	formatColumnValue,
	isUnitInterval,
	type ScoreboardColumn,
	type ScoreDirection,
} from "./scoreboard-columns";

export const RIGHT_ANSWERS_MEASURE = "right_answers";
export const WIN_RATE_MEASURE = "win_rate";

/** What the report card compares: the right answers, the win rate or one metric. */
export interface CategoryMeasure {
	id: string;
	label: string;
	/** What the number is, in one plain sentence. */
	meaning: string;
	explainTopic: string;
	direction: ScoreDirection;
	/** The value lies between 0 and 100%, so it is graded on a fixed scale. */
	isShare: boolean;
	column: ScoreboardColumn | null;
}

export interface CategoryMeasureGroup {
	label: string;
	measures: CategoryMeasure[];
}

const measureOfColumn = (column: ScoreboardColumn): CategoryMeasure => ({
	id: column.metric,
	label: column.label,
	meaning: `${column.description} The average over the questions of each category.`,
	explainTopic: column.metric,
	direction: column.direction,
	isShare: isUnitInterval(column),
	column,
});

const rightAnswersMeasure = (rule: ScoringRule): CategoryMeasure => ({
	id: RIGHT_ANSWERS_MEASURE,
	label: "Right answers",
	meaning:
		rule === "judge"
			? "How many questions it answered right. Right: the judge gave the answer 50% or more."
			: "How many questions it answered right. Right: the answer passed every check.",
	explainTopic: rule === "judge" ? "correctness_probability" : "gate_pass_rate",
	direction: "higher",
	isShare: true,
	column: null,
});

const winRateMeasure = (tieBreak: TieBreak): CategoryMeasure => ({
	id: WIN_RATE_MEASURE,
	label: "Win rate",
	meaning: `How often its answer beats the answer of another contender. When both are equally good, the ${tieBreak === "cost" ? "cheaper" : "faster"} one wins.`,
	explainTopic: "winner",
	direction: "higher",
	isShare: true,
	column: null,
});

export function categoryMeasureGroups(
	experiment: Experiment,
	tieBreak: TieBreak,
): CategoryMeasureGroup[] {
	const scorecards = experiment.scorecards ?? [];
	const recorded = CATEGORY_METRIC_COLUMNS.filter((column) =>
		scorecards.some((scorecard) => scorecard.metrics[column.metric]),
	);
	return [
		{
			label: "Who is best",
			measures: [
				rightAnswersMeasure(scoringRuleOf(experiment)),
				...(experiment.contenders.length > 1 ? [winRateMeasure(tieBreak)] : []),
			],
		},
		{ label: "Metrics", measures: recorded.map(measureOfColumn) },
		{
			label: "Your metrics",
			measures: categoryEvaluatorColumns(evaluatorsOf(experiment)).map(
				measureOfColumn,
			),
		},
	].filter((group) => group.measures.length > 0);
}

/** The measure of the address, else the right answers. */
export const categoryMeasureOf = (
	groups: readonly CategoryMeasureGroup[],
	measureId: string | undefined,
): CategoryMeasure | undefined => {
	const measures = groups.flatMap((group) => group.measures);
	return measures.find((measure) => measure.id === measureId) ?? measures[0];
};

export type Grade = "strong" | "mixed" | "weak" | "none";

export const GRADE_LABELS: Record<Grade, string> = {
	strong: "Strong",
	mixed: "Mixed",
	weak: "Weak",
	none: "No value",
};

const STRONG_FROM = 0.8;
const MIXED_FROM = 0.5;

/**
 * A share is graded on a fixed scale. A time, a cost or a count has no fixed scale, so it is
 * graded against the best value of its category.
 */
export function gradeOf(
	value: number | null,
	best: number | null,
	{ direction, isShare }: Pick<CategoryMeasure, "direction" | "isShare">,
): Grade {
	if (value === null || best === null) return "none";
	const isLowerBetter = direction === "lower";
	const againstBest = () => {
		if (value === best) return 1;
		return isLowerBetter ? best / value : value / best;
	};
	const share = isLowerBetter ? 1 - value : value;
	const level = isShare ? share : againstBest();
	if (level >= STRONG_FROM) return "strong";
	return level >= MIXED_FROM ? "mixed" : "weak";
}

export function gradeScaleText({
	direction,
	isShare,
}: Pick<CategoryMeasure, "direction" | "isShare">): string {
	if (!isShare)
		return "Strong: within 25% of the best of its category. Mixed: up to twice as far. Weak: worse than that.";
	return direction === "lower"
		? "Strong: 20% or less. Mixed: up to 50%. Weak: more than 50%."
		: "Strong: 80% or more. Mixed: 50% to 80%. Weak: under 50%.";
}

export interface ReportCardCell {
	contenderId: string;
	grade: Grade;
	/** "6 of 8 right", "wins 58%", "1.40 s". */
	text: string;
}

export interface ReportCardCategory {
	id: string;
	questions: QuestionRow[];
	cells: ReportCardCell[];
}

const rightOf = (questions: readonly QuestionRow[], contenderId: string) =>
	questions.filter((row) => row.verdicts[contenderId] === "correct").length;

/** Only the answers that arrived: while an experiment runs, a waiting question is not a wrong one. */
const answeredOf = (questions: readonly QuestionRow[], contenderId: string) =>
	questions.filter(
		(row) => (row.verdicts[contenderId] ?? "pending") !== "pending",
	);

function shareRight(
	questions: readonly QuestionRow[],
	contenderId: string,
): number | null {
	const answered = answeredOf(questions, contenderId).length;
	return answered === 0 ? null : rightOf(questions, contenderId) / answered;
}

function valuesOf(
	experiment: Experiment,
	measure: CategoryMeasure,
	report: Pick<ExperimentReport, "category_win_rates"> | undefined,
	questionsOf: (category: string) => QuestionRow[],
): CategoryRow[] {
	if (measure.id === WIN_RATE_MEASURE)
		return report ? categoryWinRates(report) : [];
	if (measure.column) return categoryMatrix(experiment, measure.column.metric);
	return categoriesOf(experiment).map((category) => {
		const questions = questionsOf(category);
		return {
			category,
			cells: Object.fromEntries(
				experiment.contenders.map(({ contender_id: contenderId }) => [
					contenderId,
					shareRight(questions, contenderId),
				]),
			),
		};
	});
}

/** One line for each category of question, one graded cell for each contender. */
export function reportCardOf(
	experiment: Experiment,
	measure: CategoryMeasure,
	report: Pick<ExperimentReport, "category_win_rates"> | undefined,
): ReportCardCategory[] {
	const rows = questionRows(experiment, scoringRuleOf(experiment));
	const questionsOf = (category: string) =>
		rows.filter((row) => row.category === category);
	const estimatedIds = estimatedContendersOf(experiment);
	const values = valuesOf(experiment, measure, report, questionsOf);
	return categoriesOf(experiment).map((category) => {
		const questions = questionsOf(category);
		const cells = values.find((row) => row.category === category)?.cells ?? {};
		const known = Object.values(cells).filter((value) => value !== null);
		const best =
			known.length === 0
				? null
				: measure.direction === "lower"
					? Math.min(...known)
					: Math.max(...known);
		return {
			id: category,
			questions,
			cells: experiment.contenders.map(({ contender_id: contenderId }) => {
				const value = cells[contenderId] ?? null;
				return {
					contenderId,
					grade: gradeOf(value, best, measure),
					text: cellText(
						measure,
						value,
						questions,
						contenderId,
						estimatedIds.has(contenderId),
					),
				};
			}),
		};
	});
}

const PERCENT = 100;

function cellText(
	measure: CategoryMeasure,
	value: number | null,
	questions: readonly QuestionRow[],
	contenderId: string,
	isCostEstimated: boolean,
): string {
	if (value === null) return "";
	if (measure.id === RIGHT_ANSWERS_MEASURE)
		return `${rightOf(questions, contenderId)} of ${answeredOf(questions, contenderId).length} right`;
	if (measure.column)
		return formatColumnValue(measure.column, value, isCostEstimated);
	return `wins ${Math.round(value * PERCENT)}%`;
}

/** The categories where a contender is weak, one entry for each contender that has one. */
export const weakSpotsOf = (
	categories: readonly ReportCardCategory[],
): { contenderId: string; categoryIds: string[] }[] =>
	(categories[0]?.cells ?? []).flatMap(({ contenderId }) => {
		const categoryIds = categories
			.filter((category) =>
				category.cells.some(
					(cell) => cell.contenderId === contenderId && cell.grade === "weak",
				),
			)
			.map((category) => category.id);
		return categoryIds.length > 0 ? [{ contenderId, categoryIds }] : [];
	});

/** The questions of a category that a contender did not get right. */
export const missedQuestions = (
	{ questions }: ReportCardCategory,
	contenderId: string,
) =>
	answeredOf(questions, contenderId).filter(
		(row) => row.verdicts[contenderId] !== "correct",
	);

/** The other contenders that got at least one of these questions right. */
export const helpersOf = (
	missed: readonly QuestionRow[],
	contenderIds: readonly string[],
	contenderId: string,
) =>
	contenderIds.filter(
		(otherId) =>
			otherId !== contenderId &&
			missed.some((row) => row.verdicts[otherId] === "correct"),
	);

/** "A", "A and B", "A, B and C". */
export const listed = (words: readonly string[]) =>
	words.length < 2
		? (words[0] ?? "")
		: `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
