import { expect, test } from "vitest";

import {
	caseDraftFrom,
	categoryChoices,
	categoryPatch,
	cellEdit,
	cellText,
	NO_CATEGORY,
	selectionState,
} from "./case-grid";
import type { DatasetCase } from "./dataset-types";

const datasetCase: DatasetCase = {
	case_id: "noctule-01",
	question: "How many vacation days?",
	expected_answer: "26 days",
	category: "single_hop_fact",
	expected_source_paths: ["policies/paid-time-off-policy.md"],
};

test("patches only the edited field, trimmed", () => {
	expect(cellEdit(datasetCase, "expected_answer", " 26 days, plus 2 ")).toEqual(
		{ kind: "patch", patch: { expected_answer: "26 days, plus 2" } },
	);
	expect(cellEdit(datasetCase, "question", "How many vacation days? ")).toEqual(
		{ kind: "unchanged" },
	);
});

test("refuses to empty a required field", () => {
	expect(cellEdit(datasetCase, "question", "  ")).toMatchObject({
		kind: "invalid",
	});
});

test("edits source paths as a comma separated list", () => {
	expect(cellText(datasetCase, "expected_source_paths")).toBe(
		"policies/paid-time-off-policy.md",
	);
	expect(cellEdit(datasetCase, "expected_source_paths", "a.md, b.md")).toEqual({
		kind: "patch",
		patch: { expected_source_paths: ["a.md", "b.md"] },
	});
	expect(
		cellEdit(
			datasetCase,
			"expected_source_paths",
			"policies/paid-time-off-policy.md,",
		),
	).toEqual({ kind: "unchanged" });
	expect(cellEdit(datasetCase, "expected_source_paths", "")).toEqual({
		kind: "patch",
		patch: { expected_source_paths: [] },
	});
});

test("clears the category through its sentinel and keeps custom ones selectable", () => {
	expect(categoryPatch(NO_CATEGORY)).toEqual({ category: null });
	expect(categoryPatch("multi_hop")).toEqual({ category: "multi_hop" });
	expect(categoryChoices("pricing").at(-1)).toBe("pricing");
	expect(categoryChoices("multi_hop")).not.toContain("pricing");
	expect(categoryChoices(null)).toHaveLength(8);
});

test("reads the selection against the shown cases only", () => {
	expect(selectionState([], ["a", "b"])).toBe("none");
	expect(selectionState(["a", "gone"], ["a", "b"])).toBe("some");
	expect(selectionState(["a", "b"], ["a", "b"])).toBe("all");
});

test("builds a new case only with its question and answer", () => {
	const typed = {
		question: " Q ",
		expectedAnswer: "A",
		category: NO_CATEGORY,
		sourcePaths: "a.md",
	};
	expect(caseDraftFrom(typed)).toEqual({
		question: "Q",
		expected_answer: "A",
		category: null,
		expected_source_paths: ["a.md"],
	});
	expect(caseDraftFrom({ ...typed, expectedAnswer: " " })).toBeNull();
});
