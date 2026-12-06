import { expect, test } from "vitest";

import { newDatasetProblem } from "./new-dataset";

const choice = {
	knowledgeBaseId: "noctule",
	hasFile: false,
	fileErrorCount: 0,
	name: "",
};

test("asks for the knowledge base before anything else", () => {
	expect(
		newDatasetProblem({ ...choice, method: "generate", knowledgeBaseId: null }),
	).toMatch(/knowledge base/);
	expect(newDatasetProblem({ ...choice, method: "generate" })).toBeNull();
});

test("needs a file to import and a name to start empty", () => {
	expect(newDatasetProblem({ ...choice, method: "import" })).toMatch(/file/);
	expect(
		newDatasetProblem({ ...choice, method: "import", hasFile: true }),
	).toBeNull();
	expect(
		newDatasetProblem({
			...choice,
			method: "import",
			hasFile: true,
			fileErrorCount: 2,
		}),
	).toMatch(/Fix the problems/);
	expect(newDatasetProblem({ ...choice, method: "empty", name: "  " })).toMatch(
		/Name/,
	);
	expect(
		newDatasetProblem({ ...choice, method: "empty", name: "Checks" }),
	).toBeNull();
});
