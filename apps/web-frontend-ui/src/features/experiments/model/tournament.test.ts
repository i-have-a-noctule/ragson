import { expect, test } from "vitest";

import {
	EMPTY_STRATEGY_DIRECTORY,
	type StrategyParameterCatalog,
} from "@/features/strategies";
import type {
	Contender,
	EvaluationCaseResult,
	RAGResult,
	StrategyRun,
} from "./experiment-types";
import {
	closestRivalry,
	contenderLabel,
	duel,
	isRightAnswer,
	qualityOf,
	rivalries,
	scoringRuleOf,
	shareDecidedByAnswer,
	standings,
} from "./tournament";

const result = (latencyMs: number, costUsd: number | null): RAGResult => ({
	answer: "",
	chunks: [],
	created_at: "2026-12-01T10:00:00Z",
	index_id: "default",
	knowledge_base_ids: ["docs"],
	latency_ms: latencyMs,
	model: "gpt",
	providers_used: [],
	query: "q",
	strategy: "simple",
	token_usage: {
		completion_tokens: 0,
		prompt_tokens: 0,
		cached_prompt_tokens: 0,
		model_calls: 1,
		cost_usd: costUsd,
	},
	trace: [],
});

const run = (
	contenderId: string,
	correct: boolean | "failed" | "pending",
	latencyMs = 100,
	costUsd: number | null = 0.001,
): StrategyRun => ({
	contender_id: contenderId,
	strategy: "simple",
	index_id: "default",
	status:
		correct === "failed"
			? "failed"
			: correct === "pending"
				? "running"
				: "done",
	result: typeof correct === "boolean" ? result(latencyMs, costUsd) : null,
	error: null,
	evaluation_error: null,
	evaluation:
		typeof correct === "boolean"
			? {
					passed: correct,
					gates: [],
					flagged_spans: [],
					unsupported_figures: [],
					evaluation_errors: [],
					reference_metrics: { correctness_probability: correct ? 0.9 : 0.1 },
				}
			: null,
});

const caseOf = (caseId: string, runs: StrategyRun[]): EvaluationCaseResult => ({
	case: {
		case_id: caseId,
		question: `Question ${caseId}`,
		expected_answer: "",
		expected_source_paths: [],
	},
	category: null,
	runs,
});

const contender = (contenderId: string, name: string | null): Contender => ({
	contender_id: contenderId,
	name,
	strategy: "hybrid_bm25",
	index_id: "semantic",
	parameters: {} as Contender["parameters"],
	query_enrichment: {},
	provider_selections: {},
	providers_used: [],
});

const cases = [
	caseOf("1", [run("a", true, 300), run("b", false, 100), run("c", true, 900)]),
	caseOf("2", [run("a", true, 200), run("b", true, 400), run("c", true, 200)]),
	caseOf("3", [run("a", false), run("b", "failed"), run("c", "pending")]),
];

const judged = (
	contenderId: string,
	correctness: number | null,
	latencyMs = 100,
	passed = true,
): StrategyRun => ({
	...run(contenderId, passed, latencyMs),
	evaluation: {
		passed,
		gates: [],
		flagged_spans: [],
		unsupported_figures: [],
		evaluation_errors: [],
		reference_metrics: { correctness_probability: correctness },
		metric_errors:
			correctness === null
				? { correctness_probability: "decision request failed: HTTP 429" }
				: {},
	},
});

test("a right answer beats a wrong one, a failed run scores zero, and a tie goes to the faster", () => {
	const aAgainstB = duel(cases, "a", "b", "latency", "judge");
	expect(
		aAgainstB.firstWins.map((outcome) => [outcome.caseId, outcome.reason]),
	).toEqual([
		["1", "answer"],
		["2", "latency"],
		["3", "answer"],
	]);
	expect(aAgainstB.secondWins).toEqual([]);
	expect(aAgainstB.shared).toBe(3);
	expect(aAgainstB.winRate).toBe(1);
});

test("two scores closer than the quality margin go to the tie-break", () => {
	const closeCases = [
		caseOf("1", [judged("a", 0.92, 500), judged("b", 0.85, 100)]),
		caseOf("2", [judged("a", 0.92, 500), judged("b", 0.8, 100)]),
	];
	const result = duel(closeCases, "a", "b", "latency", "judge");
	expect(
		result.secondWins.map((outcome) => [outcome.caseId, outcome.reason]),
	).toEqual([["1", "latency"]]);
	expect(
		result.firstWins.map((outcome) => [outcome.caseId, outcome.reason]),
	).toEqual([["2", "answer"]]);
});

test("a fast wrong answer no longer beats a slow wrong one on quality", () => {
	const wrongCases = [
		caseOf("1", [judged("a", 0.05, 100), judged("b", 0.4, 900)]),
	];
	expect(
		duel(wrongCases, "a", "b", "latency", "judge").secondWins,
	).toHaveLength(1);
});

test("a case the judge could not score leaves the win rate", () => {
	const mixedCases = [
		caseOf("1", [judged("a", 0.9), judged("b", 0.1)]),
		caseOf("2", [judged("a", 0.9), judged("b", 0.1)]),
		caseOf("3", [judged("a", 0.1), judged("b", 0.9)]),
		caseOf("4", [judged("a", 0.1), judged("b", 0.9)]),
		caseOf("5", [judged("a", 0.9), judged("b", null)]),
	];
	const result = duel(mixedCases, "a", "b", "latency", "judge");
	expect(result.notJudged.map((outcome) => outcome.caseId)).toEqual(["5"]);
	expect(result.shared).toBe(4);
	expect(result.winRate).toBe(0.5);
});

test("an unfinished run leaves its case out, and equal values are even", () => {
	const aAgainstC = duel(cases, "a", "c", "latency", "judge");
	expect(aAgainstC.shared).toBe(2);
	expect(aAgainstC.firstWins.map((outcome) => outcome.caseId)).toEqual(["1"]);
	expect(aAgainstC.even.map((outcome) => outcome.caseId)).toEqual(["2"]);
	expect(aAgainstC.winRate).toBeCloseTo(0.75);
});

test("the cost tie-break treats an unreported cost as the highest", () => {
	const costCases = [
		caseOf("1", [run("a", true, 100, null), run("b", true, 100, 0.01)]),
	];
	expect(duel(costCases, "a", "b", "cost", "judge").secondWins).toHaveLength(1);
});

test("the quality of a run reads the judge, or the checks without a judge", () => {
	expect(qualityOf(run("a", "failed"), "judge")).toBe(0);
	expect(qualityOf(judged("a", 0.7), "judge")).toBe(0.7);
	expect(qualityOf(judged("a", null), "judge")).toBeNull();
	expect(qualityOf(judged("a", null, 100, false), "gates")).toBe(0);
	expect(qualityOf(judged("a", null, 100, true), "gates")).toBe(1);
	expect(scoringRuleOf({ correctness_judge_configured: false })).toBe("gates");
	expect(scoringRuleOf({ correctness_judge_configured: true })).toBe("judge");
});

test("a failed run is a wrong answer", () => {
	expect(isRightAnswer(run("a", "failed"))).toBe(false);
	expect(isRightAnswer(run("a", true))).toBe(true);
});

test("standings rank by opponents beaten, then the average win rate", () => {
	const contenders = [
		contender("a", "A"),
		contender("b", "B"),
		contender("c", "C"),
	];
	const ranking = standings(contenders, cases, "latency", "judge");
	expect(
		ranking.map((row) => [row.number, row.beaten, row.lost, row.played]),
	).toEqual([
		[1, 2, 0, 2],
		[3, 1, 1, 2],
		[2, 0, 2, 2],
	]);
	const pairs = rivalries(contenders, cases, "latency", "judge");
	expect(pairs).toHaveLength(3);
	expect(closestRivalry(pairs)?.second.contender_id).toBe("c");
	expect(shareDecidedByAnswer(pairs)).toBeGreaterThan(0);
});

const hybridCatalog: StrategyParameterCatalog = {
	strategy: "hybrid_bm25",
	label: "Hybrid BM25",
	short_label: "Hybrid",
	description: "",
	pipeline: [],
	parameters: [],
	available: true,
	unavailable_reason: null,
};
const directory = new Map([["hybrid_bm25" as const, hybridCatalog]]);

test("a contender without a saved name shows its architecture and index", () => {
	expect(
		contenderLabel(contender("a", "Hybrid BM25 · Top k 8"), directory),
	).toBe("Hybrid BM25 · Top k 8");
	expect(contenderLabel(contender("a", null), directory)).toBe(
		"Hybrid BM25 · semantic",
	);
	expect(contenderLabel(contender("a", null), EMPTY_STRATEGY_DIRECTORY)).toBe(
		"hybrid_bm25 · semantic",
	);
});
