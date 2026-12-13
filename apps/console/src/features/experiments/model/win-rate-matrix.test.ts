import { expect, test } from "vitest";
import type { RivalrySummary } from "./experiment-types";
import { pairingRecordOf, pairingResultOf } from "./win-rate-matrix";

const rivalry: RivalrySummary = {
	first_contender_id: "a",
	second_contender_id: "b",
	first_wins: 2,
	second_wins: 1,
	even: 1,
	not_judged: 1,
	shared: 4,
	win_rate: 0.625,
	decided_by_answer: 3,
	even_band: { low: 0.45, high: 0.55 },
};

test("a cell reads its pairing from either side, an even case counting half", () => {
	expect(pairingRecordOf([rivalry], "a", "b")).toEqual({
		winRate: 0.625,
		shared: 4,
		notJudged: 1,
		evenBand: { low: 0.45, high: 0.55 },
	});
	expect(pairingRecordOf([rivalry], "b", "a")?.winRate).toBe(0.375);
});

test("a pairing with no shared case has no record", () => {
	expect(pairingRecordOf([rivalry], "a", "c")).toBeNull();
});

test("a win rate inside the band the report sends is even, not a win", () => {
	const band = rivalry.even_band;
	expect(pairingResultOf(0.52, band)).toBe("even");
	expect(pairingResultOf(0.45, band)).toBe("even");
	expect(pairingResultOf(0.57, band)).toBe("win");
	expect(pairingResultOf(0.43, band)).toBe("loss");
	expect(pairingResultOf(0.57, { low: 0.4, high: 0.6 })).toBe("even");
});
