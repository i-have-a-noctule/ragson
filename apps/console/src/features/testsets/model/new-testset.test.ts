import { expect, test } from "vitest";

import { newTestsetProblem, testsetAgentPrompt } from "./new-testset";

const choice = {
	knowledgeBaseId: "acme",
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

test("the coding agent needs nothing chosen and asks what is open", () => {
	expect(
		newTestsetProblem({
			...choice,
			method: "coding_agent",
			knowledgeBaseId: null,
		}),
	).toBeNull();
	const chosen = testsetAgentPrompt("Demo KB - Acme Corp");
	expect(chosen).toContain("(its make-testset action)");
	expect(chosen).toContain("- Knowledge base: Demo KB - Acme Corp");
	expect(chosen).not.toContain("- The knowledge base");
	expect(testsetAgentPrompt(null)).toContain("- The knowledge base");
});
