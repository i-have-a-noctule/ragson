import { expect, test } from "vitest";
import { codingAgentPrompt } from "./coding-agent-prompt";

test("names the action file, each fact and each open decision", () => {
	const prompt = codingAgentPrompt({
		action: "make-testset",
		facts: [{ label: "Knowledge base", value: "Demo KB - Acme Corp" }],
		openDecisions: ["How many cases", "The test set name"],
	});

	expect(prompt).toContain("follow actions/make-testset.md");
	expect(prompt).toContain("- Knowledge base: Demo KB - Acme Corp");
	expect(prompt).toContain("native question tool");
	expect(prompt).toContain("- How many cases\n- The test set name");
});

test("leaves out the facts and the decisions when there are none", () => {
	const prompt = codingAgentPrompt({
		action: "write-evaluator",
		facts: [],
		openDecisions: [],
	});

	expect(prompt).not.toContain("already chose");
	expect(prompt).not.toContain("question tool");
	expect(prompt).toContain("console link");
});
