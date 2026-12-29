/**
 * The win rate of one pairing, read from both sides.
 *
 * Catches:
 * - a pairing that is even for one contender and lost for the other one
 */
import { expect, test } from "vitest";
import {
	pairingRecordOf,
	pairingResultOf,
} from "@/features/experiments/model/win-rate-matrix";
import type { RivalrySummary } from "./experiment-types";

const rivalry: RivalrySummary = {
	first_contender_id: "first",
	second_contender_id: "second",
	first_wins: 11,
	second_wins: 9,
	even: 0,
	not_judged: 0,
	shared: 20,
	win_rate: 0.55,
	decided_by_answer: 20,
	even_band: { low: 0.45, high: 0.55 },
};

function resultOf(row: string, column: string, record: RivalrySummary) {
	const pairing = pairingRecordOf([record], row, column);
	return pairing && pairingResultOf(pairing.winRate, pairing.evenBand);
}

test("a pairing at the edge of the even band is even for both contenders", () => {
	expect(resultOf("first", "second", rivalry)).toBe("even");
	expect(resultOf("second", "first", rivalry)).toBe("even");
});

test("a clear win for one contender is a loss for the other one", () => {
	const clear = {
		...rivalry,
		first_wins: 12,
		second_wins: 6,
		even: 2,
		win_rate: 0.65,
	};

	expect(resultOf("first", "second", clear)).toBe("win");
	expect(resultOf("second", "first", clear)).toBe("loss");
});
