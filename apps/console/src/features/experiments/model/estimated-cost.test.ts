import { describe, expect, it } from "vitest";
import { formatCost } from "@/shared/lib/format";
import { estimatedContendersOf } from "./estimated-cost";
import type { StrategyRun } from "./experiment-types";

/**
 * Catches:
 * - a plan cost that reads as money the user paid
 * - an API contender whose real cost reads as an estimate
 */

const runOf = (contenderId: string, isEstimated: boolean): StrategyRun => ({
	contender_id: contenderId,
	strategy: "simple",
	index_id: "default",
	status: "failed",
	usage: {
		calls: 1,
		prompt_tokens: 10,
		completion_tokens: 2,
		cached_prompt_tokens: 0,
		cost_usd: 0.42,
		cost_is_estimated: isEstimated,
	},
});

describe("estimatedContendersOf", () => {
	it("names only the contenders that a plan paid for", () => {
		const cases = [
			{
				case: {
					case_id: "1",
					question: "Q",
					expected_answer: "A",
					expected_source_paths: [],
				},
				runs: [runOf("api", false), runOf("plan", true)],
			},
		];

		expect([...estimatedContendersOf({ cases })]).toEqual(["plan"]);
	});
});

describe("formatCost", () => {
	it("marks an estimate and leaves a real cost as it is", () => {
		expect([formatCost(0.42, true), formatCost(0.42)]).toEqual([
			"≈ $0.4200",
			"$0.4200",
		]);
	});
});
