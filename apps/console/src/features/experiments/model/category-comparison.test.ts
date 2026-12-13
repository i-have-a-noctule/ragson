import { expect, test } from "vitest";
import {
	bestInRow,
	type CategoryExperiment,
	categoryEvaluatorColumns,
	categoryMatrix,
	categoryMetricColumn,
	categoryWinRates,
	defaultCategoryMetricOf,
} from "./category-comparison";
import type {
	Contender,
	EvaluationCaseResult,
	MetricSummary,
	StrategyRun,
} from "./experiment-types";

const mean = (value: number): MetricSummary => ({
	mean: value,
	confidence_interval_low: value,
	confidence_interval_high: value,
	sample_count: 1,
});

const contender = (contenderId: string): Contender => ({
	contender_id: contenderId,
	name: contenderId,
	strategy: "simple",
	index_id: "default",
	parameters: {} as Contender["parameters"],
	query_enrichment: {},
	provider_selections: {},
	providers_used: [],
});

const judgedRun = (contenderId: string, correctness: number): StrategyRun => ({
	contender_id: contenderId,
	strategy: "simple",
	index_id: "default",
	status: "done",
	result: null,
	error: null,
	evaluation_error: null,
	evaluation: {
		passed: true,
		gates: [],
		flagged_spans: [],
		unsupported_figures: [],
		evaluation_errors: [],
		reference_metrics: { correctness_probability: correctness },
	},
});

const caseOf = (
	caseId: string,
	category: string | null,
	runs: StrategyRun[],
): EvaluationCaseResult => ({
	case: {
		case_id: caseId,
		question: caseId,
		expected_answer: "",
		expected_source_paths: [],
	},
	category,
	runs,
});

const experiment: CategoryExperiment = {
	contenders: [contender("a"), contender("b")],
	cases: [
		caseOf("1", "multi_hop", [judgedRun("a", 0.9), judgedRun("b", 0.1)]),
		caseOf("2", "factual", [judgedRun("a", 0.1), judgedRun("b", 0.9)]),
		caseOf("3", null, [judgedRun("a", 0.9), judgedRun("b", 0.9)]),
	],
	scorecards: [
		{
			contender_id: "a",
			strategy: "simple",
			index_id: "default",
			fallback_runs: 0,
			metrics: {},
			by_category: {
				multi_hop: { correctness_probability: mean(0.9) },
				factual: { correctness_probability: mean(0.1) },
			},
		},
		{
			contender_id: "b",
			strategy: "simple",
			index_id: "default",
			fallback_runs: 0,
			metrics: {},
			by_category: { multi_hop: { correctness_probability: mean(0.1) } },
		},
	],
};

test("a category with no scored answer for a contender gives a null cell", () => {
	expect(categoryMatrix(experiment, "correctness_probability")).toEqual([
		{ category: "factual", cells: { a: 0.1, b: null } },
		{ category: "multi_hop", cells: { a: 0.9, b: 0.1 } },
	]);
});

test("the win rate per category is the row of the report for that category", () => {
	expect(
		categoryWinRates({
			category_win_rates: [
				{ category: "factual", win_rates: { b: 1, a: 0 } },
				{ category: "multi_hop", win_rates: { a: 1, b: null } },
			],
		}),
	).toEqual([
		{ category: "factual", cells: { b: 1, a: 0 } },
		{ category: "multi_hop", cells: { a: 1, b: null } },
	]);
});

test("the best cell follows the direction of the metric, and an unknown metric falls back", () => {
	const row = { category: "x", cells: { a: 1200, b: 800, c: null } };
	expect(bestInRow(row, "lower")).toBe("b");
	expect(bestInRow(row, "higher")).toBe("a");
	expect(
		categoryMetricColumn("nonsense", "correctness_probability").metric,
	).toBe("correctness_probability");
	expect(
		categoryMetricColumn("latency_ms", "correctness_probability").metric,
	).toBe("latency_ms");
});

test("a custom metric is offered and kept when the experiment has its evaluator", () => {
	const columns = categoryEvaluatorColumns([
		{
			source: "built_in",
			evaluator_id: "concise",
			name: "Concise",
			description: "",
			instruction: "{{answer}}",
			pass_criterion: "Short.",
			fail_criterion: "Long.",
			version: "0123456789ab",
		},
	]);

	expect(
		categoryMetricColumn("custom:concise", "correctness_probability", columns)
			.label,
	).toBe("Concise");
	expect(
		categoryMetricColumn("custom:concise", "correctness_probability").metric,
	).toBe("correctness_probability");
});

test("without a judge the categories open on Passed checks", () => {
	const metricOf = (isJudged: boolean) =>
		categoryMetricColumn(
			undefined,
			defaultCategoryMetricOf({ correctness_judge_configured: isJudged }),
		).label;
	expect(metricOf(true)).toBe("Correct");
	expect(metricOf(false)).toBe("Passed checks");
});
