import { expect, test } from "vitest";

import {
	activeTestsetDetailTab,
	testsetDetailSearchSchema,
	visibleTestsetDetailTabs,
} from "./testset-detail-tabs";

test("shows How it was made only for a generated testset", () => {
	expect(visibleTestsetDetailTabs(true)).toEqual([
		"cases",
		"generation",
		"experiments",
		"details",
	]);
	expect(visibleTestsetDetailTabs(false)).toEqual([
		"cases",
		"experiments",
		"details",
	]);
});

test("falls back to Cases when the tab is missing or hidden", () => {
	expect(activeTestsetDetailTab(undefined, true)).toBe("cases");
	expect(activeTestsetDetailTab("generation", false)).toBe("cases");
	expect(activeTestsetDetailTab("experiments", false)).toBe("experiments");
});

test("drops an unknown tab from the address", () => {
	expect(testsetDetailSearchSchema.parse({ tab: "history" })).toEqual({});
	expect(testsetDetailSearchSchema.parse({ tab: "details" })).toEqual({
		tab: "details",
	});
});
