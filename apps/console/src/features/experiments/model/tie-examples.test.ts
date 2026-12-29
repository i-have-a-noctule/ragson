import { expect, test } from "vitest";
import type {
	EvaluationCaseResult,
	RivalrySummary,
	StrategyRun,
} from "./experiment-types";
import { tieExamplesOf, tieTotalsOf } from "./tie-examples";

const run = (
	contenderId: string,
	correctness: number,
	latencyMs: number,
	costUsd: number,
) =>
	({
		contender_id: contenderId,
		status: "done",
		result: { latency_ms: latencyMs, token_usage: { cost_usd: costUsd } },
		evaluation: {
			passed: true,
			reference_metrics: { correctness_probability: correctness },
		},
	}) as unknown as StrategyRun;

const caseOf = (caseId: string, runs: StrategyRun[]) =>
	({
		case: { case_id: caseId, question: caseId },
		runs,
	}) as unknown as EvaluationCaseResult;

test("an example is a tie whose winner changes with the rule, the best answers first", () => {
	const examples = tieExamplesOf(
		[
			caseOf("fair tie", [run("a", 0.6, 100, 2), run("b", 0.62, 200, 1)]),
			caseOf("best tie", [run("a", 0.95, 100, 2), run("b", 0.97, 200, 1)]),
			caseOf("clear win", [run("a", 0.9, 100, 2), run("b", 0.2, 200, 1)]),
			caseOf("faster and cheaper", [
				run("a", 0.9, 100, 1),
				run("b", 0.9, 200, 2),
			]),
		],
		"judge",
	);

	expect(examples.map((example) => example.question)).toEqual([
		"best tie",
		"fair tie",
	]);
	expect(examples[0]?.winners).toEqual({ latency: "a", cost: "b" });
});

test("a gap of exactly 10 points is not a tie, despite the float error", () => {
	expect(
		tieExamplesOf(
			[caseOf("edge", [run("a", 0.8, 100, 2), run("b", 0.9, 200, 1)])],
			"judge",
		),
	).toEqual([]);
});

test("the ties are the comparisons that the answers did not decide", () => {
	const rivalry = (shared: number, decided: number) =>
		({ shared, decided_by_answer: decided }) as RivalrySummary;
	expect(tieTotalsOf([rivalry(40, 30), rivalry(40, 35)])).toEqual({
		ties: 15,
		shared: 80,
	});
});
