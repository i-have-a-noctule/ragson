import { expect, test } from "vitest";
import type {
	Contender,
	EvaluationCaseResult,
	RAGResult,
	StrategyRun,
} from "./experiment-types";
import {
	enrichmentView,
	evaluatorRowsOf,
	filterQuestionRows,
	inspectedRun,
	NOT_APPLICABLE_TEXT,
	orderQuestionRows,
	type QuestionRow,
	questionRows,
} from "./question-inspector";

const JUDGE_ERROR = "decision request failed: HTTP 429";

const result: RAGResult = {
	answer: "Annual plans can be refunded within 30 days.",
	audit: [],
	fallbacks: [],
	chunks: [
		{
			chunk_id: "refunds::0",
			knowledge_base_id: "docs",
			concept_path: "billing/refunds.md",
			ordinal: 0,
			text: "Refunds within 30 days.",
			content_hash: "refunds",
			score: 0.82,
			concept: {
				is_stale: false,
				source_ids: [],
				status: "active",
				tags: [],
				trust_tier: "unverified",
			},
			signals: { ranking_fallback: false, facts: [] },
		},
	],
	created_at: "2026-12-01T10:00:00Z",
	index_id: "default",
	knowledge_base_ids: ["docs"],
	latency_breakdown: { vector_search: 120, answer_generation: 900 },
	latency_ms: 1200,
	model: "gpt",
	providers_used: [],
	query: "What is the refund window?",
	refused: false,
	strategy: "simple",
	token_usage: {
		completion_tokens: 0,
		prompt_tokens: 0,
		cached_prompt_tokens: 0,
		model_calls: 1,
		cost_usd: 0.002,
	},
	tool_reads: [],
	trace: [],
};

const judgedRun = (contenderId: string): StrategyRun => ({
	contender_id: contenderId,
	strategy: "simple",
	index_id: "default",
	status: "done",
	result,
	error: null,
	evaluation_error: null,
	evaluation: {
		passed: true,
		gates: [],
		flagged_spans: [],
		unsupported_figures: [],
		evaluation_errors: [],
		reference_metrics: {
			correctness_probability: 0.91,
			answer_completeness: 0.64,
			rouge_l_f1: 0.52,
		},
		reference_free_metrics: { context_faithfulness: 0.88 },
		metric_reasons: {
			rouge_l_f1: "longest common sequence of 6 words",
		},
	},
});

const unjudgedRun = (contenderId: string): StrategyRun => ({
	...judgedRun(contenderId),
	evaluation: {
		passed: true,
		gates: [],
		flagged_spans: [],
		unsupported_figures: [],
		evaluation_errors: [JUDGE_ERROR],
		reference_metrics: { correctness_probability: null },
		metric_errors: { correctness_probability: JUDGE_ERROR },
	},
});

const failedRun = (contenderId: string): StrategyRun => ({
	contender_id: contenderId,
	strategy: "simple",
	index_id: "default",
	status: "failed",
	result: null,
	error: "chat request failed",
	evaluation_error: null,
	evaluation: null,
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

const caseResult: EvaluationCaseResult = {
	case: {
		case_id: "refunds",
		question: "What is the refund window?",
		expected_answer: "30 days.",
		expected_source_paths: ["billing/refunds.md"],
	},
	category: "factual",
	runs: [judgedRun("a"), unjudgedRun("b"), failedRun("c")],
};

test("each question gets one verdict per contender", () => {
	const rows = questionRows(
		{
			cases: [caseResult],
			contenders: [contender("a"), contender("b"), contender("c")],
		},
		"judge",
	);
	expect(rows).toEqual([
		{
			caseId: "refunds",
			question: "What is the refund window?",
			category: "factual",
			verdicts: { a: "correct", b: "not_judged", c: "failed" },
			scores: { a: 0.91, b: null, c: 0 },
		},
	]);
});

const row = (
	caseId: string,
	verdicts: QuestionRow["verdicts"],
	scores: QuestionRow["scores"],
): QuestionRow => ({
	caseId,
	question: caseId,
	category: null,
	verdicts,
	scores,
});

const gridRows = [
	row("agree", { a: "correct", b: "correct" }, { a: 0.9, b: 0.8 }),
	row("split", { a: "wrong", b: "correct" }, { a: 0.2, b: 0.7 }),
	row("lost", { a: "wrong", b: "failed" }, { a: 0.1, b: 0 }),
];
const caseIdsOf = (rows: readonly QuestionRow[]) =>
	rows.map((each) => each.caseId);

test("the question filters keep the questions they name", () => {
	expect(caseIdsOf(filterQuestionRows(gridRows, "all", "a"))).toEqual([
		"agree",
		"split",
		"lost",
	]);
	expect(caseIdsOf(filterQuestionRows(gridRows, "disagree", "a"))).toEqual([
		"split",
		"lost",
	]);
	expect(
		caseIdsOf(filterQuestionRows(gridRows, "baseline_not_right", "a")),
	).toEqual(["split", "lost"]);
	expect(caseIdsOf(filterQuestionRows(gridRows, "nobody_right", "a"))).toEqual([
		"lost",
	]);
});

test("hardest first puts the lowest mean score first", () => {
	expect(caseIdsOf(orderQuestionRows(gridRows, "hardest"))).toEqual([
		"lost",
		"split",
		"agree",
	]);
	expect(caseIdsOf(orderQuestionRows(gridRows, "testset"))).toEqual([
		"agree",
		"split",
		"lost",
	]);
});

test("a run with a judge error is not judged and shows the error", () => {
	const inspected = inspectedRun(caseResult, "b", "judge");
	expect(inspected?.verdict).toBe("not_judged");
	expect(inspected?.judgeRows).toEqual([
		{
			metric: "correctness_probability",
			label: "Correct",
			text: null,
			reason: null,
			error: JUDGE_ERROR,
		},
	]);
});

test("the inspected run splits judge scores from metrics and lists passages and stages", () => {
	const inspected = inspectedRun(caseResult, "a", "judge");
	expect(inspected?.judgeRows.map((row) => [row.metric, row.text])).toEqual([
		["correctness_probability", "91%"],
		["answer_completeness", "64%"],
		["context_faithfulness", "88%"],
	]);
	expect(inspected?.metricRows).toEqual([
		{
			metric: "rouge_l_f1",
			label: "ROUGE-L",
			text: "0.520",
			reason: "longest common sequence of 6 words",
			error: null,
		},
	]);
	expect(inspected?.passages.map((passage) => passage.sourcePath)).toEqual([
		"billing/refunds.md",
	]);
	expect(inspected?.stageTimes.map((stage) => stage.component)).toEqual([
		"answer_generation",
		"vector_search",
	]);
	expect(inspectedRun(caseResult, "missing", "judge")).toBeNull();
});

test("a parent passage keeps the small chunk that the search found", () => {
	const [answered] = caseResult.runs;
	const [passage] = answered?.result?.chunks ?? [];
	if (!answered?.result || !passage)
		throw new Error("the fixture has no passage");
	const withParent: EvaluationCaseResult = {
		...caseResult,
		runs: [
			{
				...answered,
				result: {
					...answered.result,
					chunks: [
						passage,
						{
							...passage,
							chunk_id: "refunds::1",
							signals: {
								ranking_fallback: false,
								facts: [],
								matched_text: "30 days",
							},
						},
						{
							...passage,
							chunk_id: "refunds::2",
							signals: {
								ranking_fallback: false,
								facts: [],
								matched_text: passage.text,
							},
						},
					],
				},
			},
		],
	};
	expect(
		inspectedRun(withParent, "a", "judge")?.passages.map(
			(row) => row.matchedText,
		),
	).toEqual([null, "30 days", null]);
});

test("a metric outside the scoreboard gets a readable label and its own format", () => {
	const withCount: EvaluationCaseResult = {
		...caseResult,
		runs: [
			{
				...judgedRun("a"),
				evaluation: {
					passed: true,
					gates: [],
					flagged_spans: [],
					unsupported_figures: [],
					evaluation_errors: [],
					reference_free_metrics: { citations_outside_context_count: 2 },
				},
			},
		],
	};
	expect(inspectedRun(withCount, "a", "judge")?.metricRows).toEqual([
		{
			metric: "citations_outside_context_count",
			label: "Citations outside context",
			text: "2",
			reason: null,
			error: null,
		},
	]);
});

const NO_USAGE = {
	prompt_tokens: 0,
	completion_tokens: 0,
	cached_prompt_tokens: 0,
	cost_usd: null,
	calls: 0,
};

test("the enrichment view lists each technique with what it searched", () => {
	const view = enrichmentView({
		...result,
		enrichment: {
			search_queries: ["Who approves travel?", "How fast are refunds?"],
			root_folders: [],
			route_widened: true,
			steps: [
				{
					technique: "routing",
					search_queries: ["q"],
					root_folders: [],
					usage: NO_USAGE,
					latency_ms: 120,
				},
				{
					technique: "decomposition",
					search_queries: ["Who approves travel?", "How fast are refunds?"],
					root_folders: [],
					usage: NO_USAGE,
					latency_ms: 300,
				},
			],
		},
	});

	expect(view?.steps.map((step) => [step.label, step.detail])).toEqual([
		["Route", "the whole index"],
		["Decompose", "Who approves travel? · How fast are refunds?"],
	]);
	expect(view?.searchQueries).toHaveLength(2);
	expect(view?.isRouteWidened).toBe(true);
	expect(view?.milliseconds).toBe(420);
	expect(enrichmentView(result)).toBeNull();
});

test("evaluator rows show a percentage, a neutral not applicable and an error", () => {
	const run = {
		...judgedRun("a"),
		evaluation: {
			passed: true,
			gates: [],
			evaluation_errors: [],
			flagged_spans: [],
			unsupported_figures: [],
			custom_metrics: {
				"custom:concise": 0.75,
				"custom:needs_reference": null,
				"custom:broken": null,
			},
			custom_metric_reasons: {
				"custom:needs_reference": "Not applicable: the case has no category.",
			},
			custom_metric_errors: { "custom:broken": "decision request failed" },
		},
	};

	expect(
		evaluatorRowsOf(run, []).map((row) => [row.label, row.text, row.error]),
	).toEqual([
		["concise", "75%", null],
		["needs_reference", NOT_APPLICABLE_TEXT, null],
		["broken", NOT_APPLICABLE_TEXT, "decision request failed"],
	]);
});
