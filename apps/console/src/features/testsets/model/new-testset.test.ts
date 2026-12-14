import { expect, test } from "vitest";

import { newTestsetProblem } from "./new-testset";

const choice = {
	knowledgeBaseId: "noctule",
	hasFile: false,
	fileErrorCount: 0,
	name: "",
};

test("asks for the knowledge base before anything else", () => {
	expect(
		newTestsetProblem({ ...choice, method: "generate", knowledgeBaseId: null }),
	).toMatch(/knowledge base/);
	expect(newTestsetProblem({ ...choice, method: "generate" })).toBeNull();
});

test("needs a file to import and a name to start empty", () => {
	expect(newTestsetProblem({ ...choice, method: "import" })).toMatch(/file/);
	expect(
		newTestsetProblem({ ...choice, method: "import", hasFile: true }),
	).toBeNull();
	expect(
		newTestsetProblem({
			...choice,
			method: "import",
			hasFile: true,
			fileErrorCount: 2,
		}),
	).toMatch(/Fix the problems/);
	expect(newTestsetProblem({ ...choice, method: "empty", name: "  " })).toMatch(
		/Name/,
	);
	expect(
		newTestsetProblem({ ...choice, method: "empty", name: "Checks" }),
	).toBeNull();
});
