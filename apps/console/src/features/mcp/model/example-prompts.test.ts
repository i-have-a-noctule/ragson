import { expect, test } from "vitest";
import {
	FIRST_PROMPTS,
	MAIN_CAPABILITIES,
	MORE_CAPABILITIES,
} from "./example-prompts";

// The tool list of ragson_cli; update it when the MCP server adds or renames a tool.
const RAGSON_TOOL_NAMES = [
	"ask_question",
	"build_entity_graph",
	"build_index",
	"cancel_experiment",
	"create_experiment",
	"create_testset",
	"delete",
	"edit_testset",
	"get_entity_graph_batch",
	"get_experiment",
	"get_knowledge_base",
	"get_status",
	"get_testset",
	"preview_chunking",
	"rescore_experiment",
	"save_entity_graph_batch",
	"save_evaluator",
	"upload_documents",
];

const PROMPTS = [...MAIN_CAPABILITIES, ...MORE_CAPABILITIES];

test("the capabilities cover every tool of the MCP server, and only those", () => {
	const namedTools = new Set(PROMPTS.flatMap((prompt) => prompt.tools));

	expect([...namedTools].sort()).toEqual(RAGSON_TOOL_NAMES);
});

test("a prompt names the ragson skill, and its action when it has one", () => {
	for (const prompt of PROMPTS) {
		expect(prompt.text).toMatch(/^Use the ragson skill to /);
		if (prompt.action)
			expect(prompt.text).toContain(`(its ${prompt.action} action)`);
		expect(prompt.text).not.toContain("skill://");
	}
});

test("the onboarding offers the setup, the knowledge base and the experiment prompts", () => {
	expect(FIRST_PROMPTS.map((prompt) => prompt.text)).toEqual(
		["setup", "knowledge-bases", "experiments"].map(
			(id) => PROMPTS.find((capability) => capability.id === id)?.text,
		),
	);
});
