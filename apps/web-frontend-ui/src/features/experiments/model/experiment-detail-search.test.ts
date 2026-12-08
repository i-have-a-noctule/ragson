import { expect, test } from "vitest";

import {
	duelKey,
	duelPair,
	experimentDetailSearchSchema,
} from "./experiment-detail-search";

test("a duel key round-trips only for two different known contenders", () => {
	const ids = ["contender-1", "contender-2"];
	expect(duelPair(duelKey("contender-1", "contender-2"), ids)).toEqual([
		"contender-1",
		"contender-2",
	]);
	expect(duelPair(duelKey("contender-1", "contender-1"), ids)).toBeNull();
	expect(duelPair(duelKey("contender-1", "gone"), ids)).toBeNull();
	expect(duelPair("a~b~c", ["a", "b", "c"])).toBeNull();
	expect(duelPair(undefined, ids)).toBeNull();
});

test("an unknown tie-break falls back to the default", () => {
	expect(experimentDetailSearchSchema.parse({ tie: "fastest" })).toEqual({});
	expect(experimentDetailSearchSchema.parse({ tie: "cost" })).toEqual({
		tie: "cost",
	});
});

test("an unknown result view falls back to the overview", () => {
	expect(experimentDetailSearchSchema.parse({ view: "nonsense" })).toEqual({});
	expect(experimentDetailSearchSchema.parse({ view: "latency" })).toEqual({
		view: "latency",
	});
});

test("an unknown chart axis or question filter falls back to its default", () => {
	expect(
		experimentDetailSearchSchema.parse({
			axis: "tokens",
			questions: "some",
			order: "random",
		}),
	).toEqual({});
	expect(
		experimentDetailSearchSchema.parse({
			axis: "latency",
			questions: "nobody_right",
			order: "hardest",
		}),
	).toEqual({ axis: "latency", questions: "nobody_right", order: "hardest" });
});
