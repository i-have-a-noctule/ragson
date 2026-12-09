import { expect, test } from "vitest";
import type {
	Contender,
	EvaluationCaseResult,
	MetricSummary,
	StrategyRun,
	StrategyScorecard,
} from "./experiment-types";
import { defaultPriceAxisOf, verdictOf, verdictText } from "./verdict";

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

const run = (
	contenderId: string,
	correctness: number | null,
	passed = true,
): StrategyRun => ({
	contender_id: contenderId,
	strategy: "simple",
	index_id: "default",
	status: "done",
	result: null,
	error: null,
	evaluation_error: null,
	evaluation: {
		passed,
		gates: [],
		flagged_spans: [],
		unsupported_figures: [],
		evaluation_errors: [],
		reference_metrics:
			correctness === null ? {} : { correctness_probability: correctness },
	},
});

const caseOf = (caseId: string, runs: StrategyRun[]): EvaluationCaseResult => ({
	case: {
		case_id: caseId,
		question: caseId,
		expected_answer: "",
		expected_source_paths: [],
	},
	category: null,
	runs,
});

const summary = (mean: number): MetricSummary => ({
	mean,
	confidence_interval_low: mean,
	confidence_interval_high: mean,
	sample_count: 2,
});

const scorecard = (
	contenderId: string,
	correctness: number,
	latencyMs: number,
	costUsd: number | null,
): StrategyScorecard => ({
	contender_id: contenderId,
	strategy: "simple",
	index_id: "default",
	metrics: {
		correctness_probability: summary(correctness),
		latency_ms: summary(latencyMs),
		...(costUsd === null ? {} : { cost_usd: summary(costUsd) }),
	},
});

const contenders = [
	contender("simple"),
	contender("agentic"),
	contender("hybrid"),
];
const cases = [
	caseOf("1", [run("simple", 0.9), run("agentic", 0.9), run("hybrid", 0.9)]),
	caseOf("2", [run("simple", 0.1), run("agentic", 0.8), run("hybrid", 0.6)]),
];
const scorecards = [
	scorecard("simple", 0.5, 1000, 0.001),
	scorecard("agentic", 0.85, 8000, 0.02),
	scorecard("hybrid", 0.75, 1500, 0.002),
];

test("the verdict ranks contenders by quality and names the leaders", () => {
	const verdict = verdictOf(contenders, cases, scorecards, "simple", "judge");

	expect(verdict.rows.map((row) => row.contender.contender_id)).toEqual([
		"agentic",
		"hybrid",
		"simple",
	]);
	expect(verdict.best?.contender.contender_id).toBe("agentic");
	expect(verdict.baseline?.contender.contender_id).toBe("simple");
	expect(verdict.fastest?.contender.contender_id).toBe("simple");
	expect(verdict.cheapest?.contender.contender_id).toBe("simple");
	expect(verdict.balanced?.contender.contender_id).toBe("hybrid");
	expect(verdict.rows[0]).toMatchObject({
		number: 2,
		rightAnswers: 2,
		questionCount: 2,
	});
});

test("the balance leaves out cost when a contender reports none", () => {
	const verdict = verdictOf(
		contenders,
		cases,
		[
			scorecard("simple", 0.5, 1000, null),
			scorecard("agentic", 0.85, 1100, 0.02),
			scorecard("hybrid", 0.75, 1500, 0.002),
		],
		"simple",
		"judge",
	);

	expect(verdict.cheapest?.contender.contender_id).toBe("hybrid");
	expect(verdict.balanced?.contender.contender_id).toBe("agentic");
});

test("without a judge, quality is the share of answers that passed", () => {
	const verdict = verdictOf(
		[contender("simple")],
		[
			caseOf("1", [run("simple", null, true)]),
			caseOf("2", [run("simple", null, false)]),
		],
		[],
		null,
		"gates",
	);

	expect(verdict.rows[0].quality).toBe(0.5);
	expect(verdict.balanced).toBeNull();
	expect(verdict.baseline?.contender.contender_id).toBe("simple");
});

test("the verdict text names the winner, its gain and the balance", () => {
	const verdict = verdictOf(contenders, cases, scorecards, "simple", "judge");
	const text = verdictText(
		verdict,
		(outcome) => outcome.contender.contender_id,
		"judge",
	);

	expect(text?.headline).toBe(
		"agentic answers best: 85.0% correct, +35.0 pts over the baseline simple.",
	);
	expect(text?.details).toEqual([
		"simple is the fastest and the cheapest (1.00 s and $0.10 per 100 questions).",
		"For a balance of quality, speed and cost, hybrid keeps 88% of the quality of agentic for 10% of its cost and 19% of its time.",
	]);
});

test("the verdict has no text before any answer is scored", () => {
	const verdict = verdictOf(contenders, [], [], "simple", "judge");
	expect(verdictText(verdict, () => "", "judge")).toBeNull();
});

test("the chart starts on cost only when a contender reports one", () => {
	const withCost = verdictOf(contenders, cases, scorecards, "simple", "judge");
	const withoutCost = verdictOf(
		contenders,
		cases,
		[scorecard("simple", 0.5, 1000, null)],
		"simple",
		"judge",
	);

	expect(defaultPriceAxisOf(withCost)).toBe("cost");
	expect(defaultPriceAxisOf(withoutCost)).toBe("latency");
});
