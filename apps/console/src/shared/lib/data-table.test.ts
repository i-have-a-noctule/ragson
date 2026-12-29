import { expect, test } from "vitest";
import {
	groupAtTop,
	keysBetween,
	nextSort,
	selectionState,
	sortRows,
	withKeys,
} from "./data-table";

const rows = [
	{ name: "northwind_corp", cases: 27 },
	{ name: "E2E import", cases: null },
	{ name: "testset 10", cases: 2 },
	{ name: "testset 9", cases: 15 },
];

test("sorts text by its natural order and numbers by value", () => {
	expect(
		sortRows(rows, (row) => row.name, "ascending").map((row) => row.name),
	).toEqual(["E2E import", "northwind_corp", "testset 9", "testset 10"]);
	expect(
		sortRows(rows, (row) => row.cases, "descending").map((row) => row.cases),
	).toEqual([27, 15, 2, null]);
});

test("keeps rows with no value last in both directions", () => {
	expect(
		sortRows(rows, (row) => row.cases, "ascending").map((row) => row.cases),
	).toEqual([2, 15, 27, null]);
});

test("keeps the order of equal rows", () => {
	const ties = [
		{ id: "a", group: 1 },
		{ id: "b", group: 1 },
		{ id: "c", group: 0 },
	];
	expect(
		sortRows(ties, (row) => row.group, "descending").map((row) => row.id),
	).toEqual(["a", "b", "c"]);
});

test("turns the direction of the sorted column, and starts a new column at its own direction", () => {
	expect(
		nextSort({ columnId: "name", direction: "ascending" }, "name", "ascending"),
	).toEqual({ columnId: "name", direction: "descending" });
	expect(
		nextSort(
			{ columnId: "name", direction: "ascending" },
			"cases",
			"descending",
		),
	).toEqual({ columnId: "cases", direction: "descending" });
	expect(nextSort(null, "name", "ascending")).toEqual({
		columnId: "name",
		direction: "ascending",
	});
});

test("reports none, some or all of the selectable rows", () => {
	expect(selectionState([], ["a", "b"])).toBe("none");
	expect(selectionState(["a", "gone"], ["a", "b"])).toBe("some");
	expect(selectionState(["b", "a"], ["a", "b"])).toBe("all");
	expect(selectionState([], [])).toBe("none");
});

test("selects a range in the order shown, in either direction", () => {
	const shown = ["a", "b", "c", "d"];
	expect(keysBetween(shown, "b", "d")).toEqual(["b", "c", "d"]);
	expect(keysBetween(shown, "d", "b")).toEqual(["b", "c", "d"]);
	expect(keysBetween(shown, "gone", "c")).toEqual(["c"]);
});

test("checks or clears several keys together", () => {
	expect(withKeys(["a"], ["b", "c"], true)).toEqual(["a", "b", "c"]);
	expect(withKeys(["a", "b", "c"], ["a", "c"], false)).toEqual(["b"]);
});

test("the group at the top is the last one whose heading reached the line", () => {
	const tops = [40, 600, 1000];
	expect(groupAtTop(tops, 0)).toBe(0);
	expect(groupAtTop(tops, 598)).toBe(0);
	expect(groupAtTop(tops, 599.5)).toBe(1);
	expect(groupAtTop(tops, 5000)).toBe(2);
	expect(groupAtTop([], 0)).toBe(0);
});
