import { expect, test } from "vitest";
import type { ContenderOutcome, Verdict } from "./experiment-types";
import { outcomeNotes, outcomeOf, verdictText } from "./verdict";

const outcome = (
	contenderId: string,
	number: number,
	quality: number | null,
	latencyMs: number,
	costUsd: number | null,
): ContenderOutcome => ({
	contender_id: contenderId,
	number,
	quality,
	quality_confidence_low: quality,
	quality_confidence_high: quality,
	right_answers: 2,
	wrong_answers: 0,
	question_count: 2,
	failed_runs: 0,
	unscored: 0,
	fallback_runs: 0,
	latency_ms: latencyMs,
	cost_usd: costUsd,
});

const verdict: Verdict = {
	balance_weights: { quality: 0.5, speed: 0.25, cost: 0.25 },
	rows: [
		outcome("agentic", 2, 0.85, 8000, 0.02),
		outcome("hybrid", 3, 0.75, 1500, 0.002),
		outcome("simple", 1, 0.5, 1000, 0.001),
	],
	best_contender_id: "agentic",
	too_close_to_call: null,
	baseline_contender_id: "simple",
	fastest_contender_id: "simple",
	cheapest_contender_id: "simple",
	balanced_contender_id: "hybrid",
};

test("the verdict text names the winner, its gain and the balance", () => {
	const text = verdictText(verdict, (row) => row.contender_id, "judge");

	expect(text?.headline).toBe(
		"agentic answers best: 85.0% correct, +35.0 pts over the baseline simple.",
	);
	expect(text?.details).toEqual([
		"simple is the fastest and the cheapest (1.00 s and $0.10 per 100 questions).",
		"For a balance of quality, speed and cost, hybrid keeps 88% of the quality of agentic for 10% of its cost and 19% of its time.",
	]);
});

test("the verdict has no text before any answer is scored", () => {
	const unscored: Verdict = {
		...verdict,
		rows: [outcome("simple", 1, null, 1000, null)],
		best_contender_id: null,
	};
	expect(verdictText(unscored, () => "", "judge")).toBeNull();
});

test("a verdict whose leaders overlap names no winner and says it is too close", () => {
	const tooClose: Verdict = {
		...verdict,
		best_contender_id: null,
		too_close_to_call: {
			first_contender_id: "agentic",
			second_contender_id: "hybrid",
		},
	};

	const text = verdictText(tooClose, (row) => row.contender_id, "judge");

	expect(text?.headline).toBe(
		"Too close to call: agentic (85.0% correct) and hybrid (75.0%) are within each other's 95% confidence interval.",
	);
	expect(text?.details).toEqual([
		"simple is the fastest and the cheapest (1.00 s and $0.10 per 100 questions).",
	]);
});

test("a row names its failed runs, unscored answers and rerank fallbacks", () => {
	expect(
		outcomeNotes({
			...outcome("hybrid", 3, 0.4, 1500, null),
			failed_runs: 1,
			unscored: 2,
			fallback_runs: 3,
		}),
	).toEqual(["1 failed run", "2 unscored answers", "3 rerank fallbacks"]);
	expect(outcomeNotes(outcome("simple", 1, 0.5, 1000, null))).toEqual([]);
});

test("a verdict leader resolves to its row, and an unnamed one to null", () => {
	expect(outcomeOf(verdict, "hybrid")?.number).toBe(3);
	expect(outcomeOf(verdict, null)).toBeNull();
});
