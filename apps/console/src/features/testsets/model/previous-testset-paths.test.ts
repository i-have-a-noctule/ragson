import { expect, test } from "vitest";

import { testsetHrefOf } from "./previous-testset-paths";

test("an old datasets link opens the same testsets screen with its search", () => {
	expect(testsetHrefOf("/datasets")).toBe("/testsets");
	expect(testsetHrefOf("/datasets?source=generated")).toBe(
		"/testsets?source=generated",
	);
	expect(testsetHrefOf("/datasets/abc123")).toBe("/testsets/abc123");
	expect(testsetHrefOf("/datasets/new?knowledgeBaseId=noctule")).toBe(
		"/testsets/new?knowledgeBaseId=noctule",
	);
});

test("a path that only starts with the same letters stays as it is", () => {
	expect(testsetHrefOf("/datasetsmore")).toBe("/datasetsmore");
	expect(testsetHrefOf("/experiments")).toBe("/experiments");
});
