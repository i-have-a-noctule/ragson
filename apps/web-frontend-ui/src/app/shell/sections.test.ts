import { expect, test } from "vitest";

import { sectionForShortcut, sectionOf } from "./sections";

test("finds the section of a nested path", () => {
	expect(sectionOf("/experiments/abc")?.label).toBe("Experiments");
	expect(sectionOf("/datasets")?.label).toBe("Datasets");
	expect(sectionOf("/datasets-old")).toBeUndefined();
	expect(sectionOf("/")).toBeUndefined();
});

test("maps number keys to sections", () => {
	expect(sectionForShortcut("5")?.path).toBe("/strategies");
	expect(sectionForShortcut("9")).toBeUndefined();
});
