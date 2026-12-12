import { expect, test } from "vitest";

import {
	groupedSections,
	SECTIONS,
	sectionForShortcut,
	sectionOf,
} from "./sections";

test("finds the section of a nested path", () => {
	expect(sectionOf("/experiments/abc")?.label).toBe("Experiments");
	expect(sectionOf("/testsets/generate")?.label).toBe("Test sets");
	expect(sectionOf("/testsets-old")).toBeUndefined();
	expect(sectionOf("/")).toBeUndefined();
});

test("maps number keys to sections", () => {
	expect(sectionForShortcut("1")?.path).toBe("/experiments");
	expect(sectionForShortcut("4")?.path).toBe("/strategies");
	expect(sectionForShortcut("7")?.path).toBe("/mcp");
	expect(sectionForShortcut("8")?.path).toBe("/prompts");
	expect(sectionForShortcut("9")).toBeUndefined();
});

test("groups sections in menu order", () => {
	const groups = groupedSections(SECTIONS);
	expect(groups.map((group) => group.label)).toEqual([
		"Run",
		"Data",
		"Configure",
		"Agents",
	]);
	expect(groups[0]?.sections.map((section) => section.label)).toEqual([
		"Experiments",
	]);
	expect(groups[2]?.sections.map((section) => section.label)).toEqual([
		"Architectures",
		"Models",
		"Storage",
		"Prompts",
	]);
});
