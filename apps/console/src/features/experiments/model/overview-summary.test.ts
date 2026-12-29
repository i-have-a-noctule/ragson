import { expect, test } from "vitest";
import type { ContenderOutcome, Verdict } from "./experiment-types";
import {
	overviewColumnsOf,
	reasonOf,
	recommendationOf,
	standoutsOf,
} from "./overview-summary";

const outcome = (
	contenderId: string,
	facts: Partial<ContenderOutcome>,
): ContenderOutcome => ({
	contender_id: contenderId,
	number: 1,
	quality: 0.5,
	quality_confidence_low: 0.4,
	quality_confidence_high: 0.6,
	right_answers: 20,
	wrong_answers: 20,
	question_count: 40,
	failed_runs: 0,
	unscored: 0,
	fallback_runs: 0,
	latency_ms: 1000,
	cost_usd: 0.001,
	...facts,
});

const agentic = outcome("agentic", {
	quality: 0.75,
	right_answers: 31,
	latency_ms: 8000,
	cost_usd: 0.004,
});
const hybrid = outcome("hybrid", {
	quality: 0.72,
	right_answers: 29,
	latency_ms: 1500,
	cost_usd: 0.002,
});
const simple = outcome("simple", {});

const tooClose: Verdict = {
	balance_weights: { quality: 0.5, speed: 0.25, cost: 0.25 },
	rows: [agentic, hybrid, simple],
	best_contender_id: null,
	too_close_to_call: {
		first_contender_id: "agentic",
		second_contender_id: "hybrid",
	},
	baseline_contender_id: "simple",
	fastest_contender_id: "simple",
	cheapest_contender_id: "simple",
	balanced_contender_id: "hybrid",
};
const clear: Verdict = {
	...tooClose,
	best_contender_id: "agentic",
	too_close_to_call: null,
};
const nameOf = (contenderId: string) => contenderId;

const recommend = (verdict: Verdict) => {
	const recommendation = recommendationOf(verdict);
	if (!recommendation) throw new Error("no recommendation");
	return recommendation;
};

test("a clear winner is the pick, and the reason claims nothing more", () => {
	const recommendation = recommend(clear);

	expect(recommendation.pick).toBe(agentic);
	expect(reasonOf(recommendation, nameOf)).toBe(
		"agentic gives the best answers, and its lead is clear.",
	);
});

test("without a clear winner the balanced contender is the pick, and the reason says what the rival costs", () => {
	const recommendation = recommend(tooClose);

	expect(recommendation).toMatchObject({ pick: hybrid, rival: agentic });
	expect(reasonOf(recommendation, nameOf)).toBe(
		"agentic got 2 more right than hybrid, but that lead is too small to trust, and agentic costs 2.0 times as much.",
	);
});

test("one contender that is the fastest and the cheapest shows once", () => {
	expect(
		standoutsOf(tooClose, recommend(tooClose)).map(({ id, outcome: row }) => [
			id,
			row.contender_id,
		]),
	).toEqual([
		["pick", "hybrid"],
		["most_right", "agentic"],
		["fast_cheap", "simple"],
	]);
});

test("two contenders that trade quality for speed and cost get no pick, whichever comes first", () => {
	for (const balanced of ["agentic", "simple"]) {
		const recommendation = recommend({
			...tooClose,
			rows: [agentic, simple],
			balanced_contender_id: balanced,
		});
		expect(recommendation.isPick).toBe(false);
		expect(
			standoutsOf(tooClose, recommendation).map(({ id, outcome: row }) => [
				id,
				row.contender_id,
			]),
		).toEqual([
			["most_right", "agentic"],
			["fast_cheap", "simple"],
		]);
	}
});

test("nothing is recommended before an answer is scored", () => {
	expect(
		recommendationOf({
			...tooClose,
			rows: [outcome("simple", { quality: null })],
		}),
	).toBeNull();
});

test("a cost that no contender reports gets no column, and equal values are all the best", () => {
	const columns = overviewColumnsOf({
		...tooClose,
		rows: [hybrid, simple].map((row) => ({
			...row,
			cost_usd: null,
			latency_ms: 1000,
		})),
	});

	expect(columns.map((column) => column.id)).toEqual(["right", "wait"]);
	expect([...(columns[1]?.bestIds ?? [])]).toEqual(["hybrid", "simple"]);
});
