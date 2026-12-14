import { expect, test } from "vitest";

import { nameWithinGroup } from "./testset-names";

test("drops the knowledge base name and its separator", () => {
	expect(
		nameWithinGroup("General-example · generated 2026-10-22", [
			"General-example",
			"general_example",
		]),
	).toBe("Generated 2026-10-22");
});

test("matches the knowledge base id when the name uses it", () => {
	expect(
		nameWithinGroup("noctule_corp - seed questions", ["noctule_corp"]),
	).toBe("Seed questions");
});

test("keeps names that equal the group or only share its first letters", () => {
	expect(nameWithinGroup("noctule_corp", ["noctule_corp"])).toBe(
		"noctule_corp",
	);
	expect(nameWithinGroup("General-examples", ["General-example"])).toBe(
		"General-examples",
	);
	expect(nameWithinGroup("E2E JSON import", ["General-example"])).toBe(
		"E2E JSON import",
	);
});
