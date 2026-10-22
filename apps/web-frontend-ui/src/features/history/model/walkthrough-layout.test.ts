import { expect, test } from "vitest";

import {
	clipLabel,
	conceptName,
	GRAPH_HEIGHT,
	GRAPH_WIDTH,
	graphPosition,
	movementOf,
	trackPosition,
} from "./walkthrough-layout";

const entry = (rank: number, previousRank: number | null) => ({
	passageId: "p",
	rank,
	scoreLabel: "",
	barPercent: 0,
	previousRank,
	outcome: "kept" as const,
	tags: [],
});

test("describes how far a passage moved", () => {
	expect(movementOf(entry(2, 5))).toEqual({ shift: 3, text: "up 3" });
	expect(movementOf(entry(4, 1))).toEqual({ shift: -3, text: "down 3" });
	expect(movementOf(entry(1, null))).toEqual({ shift: 0, text: "" });
});

test("shortens concept names and labels", () => {
	expect(conceptName("policies/paid-time-off.md")).toBe("paid-time-off");
	expect(clipLabel("abcdef", 4)).toBe("abc…");
	expect(clipLabel("abc", 4)).toBe("abc");
});

test("places graph nodes on an ellipse and marks track steps", () => {
	expect(graphPosition(0, 4, 100, 0)).toEqual({
		x: GRAPH_WIDTH / 2 + 145,
		y: GRAPH_HEIGHT / 2,
	});
	expect([0, 1, 2].map((index) => trackPosition(index, 1))).toEqual([
		"done",
		"current",
		"todo",
	]);
});
