import { expect, test } from "vitest";

import {
	HYBRID_RANKING,
	MULTI_QUERY_RANKING,
	reciprocalRankFusion,
} from "./explainer-sample";

test("adds 1 / (60 + rank) from every list a passage appears in", () => {
	const [first, second] = reciprocalRankFusion([
		["carryover", "policy2024"],
		["policy2024"],
	]);
	expect(first.id).toBe("policy2024");
	expect(first.score).toBeCloseTo(1 / 62 + 1 / 61);
	expect(first.ranks).toEqual([2, 1]);
	expect(second.id).toBe("carryover");
	expect(second.ranks).toEqual([1, 0]);
});

test("puts the current policy first once BM25 and vectors agree", () => {
	expect(HYBRID_RANKING.slice(0, 5).map((passage) => passage.id)).toEqual([
		"carryover",
		"policy2024",
		"benefits",
		"entitlement",
		"valenciaHolidays",
	]);
});

test("lets the deadline variants pull the fiscal calendar into the top 5", () => {
	const topFive = MULTI_QUERY_RANKING.slice(0, 5).map((passage) => passage.id);
	expect(topFive).toContain("fiscalCalendar");
	expect(topFive[0]).toBe("carryover");
});
