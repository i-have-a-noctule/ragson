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
	rivalries,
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
	provider_selections: {},
	providers_used: [],
});

const cases = [
	caseOf("1", [run("a", true, 300), run("b", false, 100), run("c", true, 900)]),
	caseOf("2", [run("a", true, 200), run("b", true, 400), run("c", true, 200)]),
	caseOf("3", [run("a", false), run("b", "failed"), run("c", "pending")]),
];

test("a right answer beats a wrong one; the faster one takes a tie, even against a failed run", () => {
	const aAgainstB = duel(cases, "a", "b", "latency");
	expect(
		aAgainstB.firstWins.map((outcome) => [outcome.caseId, outcome.reason]),
	).toEqual([
		["1", "answer"],
		["2", "latency"],
		["3", "latency"],
	]);
	expect(aAgainstB.secondWins).toEqual([]);
	expect(aAgainstB.shared).toBe(3);
	expect(aAgainstB.winRate).toBe(1);
});

test("an unfinished run leaves its case out, and equal values are even", () => {
	const aAgainstC = duel(cases, "a", "c", "latency");
	expect(aAgainstC.shared).toBe(2);
	expect(aAgainstC.firstWins.map((outcome) => outcome.caseId)).toEqual(["1"]);
	expect(aAgainstC.even.map((outcome) => outcome.caseId)).toEqual(["2"]);
	expect(aAgainstC.winRate).toBeCloseTo(0.75);
});

test("the cost tie-break treats an unreported cost as the highest", () => {
	const costCases = [
		caseOf("1", [run("a", true, 100, null), run("b", true, 100, 0.01)]),
	];
	expect(duel(costCases, "a", "b", "cost").secondWins).toHaveLength(1);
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
	const ranking = standings(contenders, cases, "latency");
	expect(
		ranking.map((row) => [row.number, row.beaten, row.lost, row.played]),
	).toEqual([
		[1, 2, 0, 2],
		[3, 1, 1, 2],
		[2, 0, 2, 2],
	]);
	const pairs = rivalries(contenders, cases, "latency");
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
