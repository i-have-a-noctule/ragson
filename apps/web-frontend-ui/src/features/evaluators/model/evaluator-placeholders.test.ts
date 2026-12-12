import { expect, test } from "vitest";
import {
	placeholdersOf,
	unknownPlaceholders,
	withPlaceholderAt,
} from "./evaluator-placeholders";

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

test("a placeholder goes in at the caret and the caret moves after it", () => {
	expect(withPlaceholderAt("ab", 1, "answer")).toEqual({
		instruction: "a{{answer}}b",
		caret: 11,
	});
});
