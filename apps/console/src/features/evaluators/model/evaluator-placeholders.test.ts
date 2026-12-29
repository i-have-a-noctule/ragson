import { expect, test } from "vitest";
import { placeholdersOf, unknownPlaceholders } from "./evaluator-placeholders";

test("placeholders are read once each, with or without spaces", () => {
	expect(placeholdersOf("{{question}} {{ answer }} {{question}}")).toEqual([
		"question",
		"answer",
	]);
});

test("an unknown placeholder is named", () => {
	expect(unknownPlaceholders("{{questoin}} {{answer}}", ["answer"])).toEqual([
		"questoin",
	]);
});
