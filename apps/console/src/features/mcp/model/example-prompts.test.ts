import { expect, test } from "vitest";
import { EXAMPLE_PROMPT_GROUPS } from "./example-prompts";

// The tool list of ragson_cli; update it when the MCP server adds or renames a tool.
const RAGSON_TOOL_NAMES = new Set([
	"ask_question",
	"build_entity_graph",
	"build_index",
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
	"cancel_experiment",
	"save_entity_graph_batch",
	"save_evaluator",
	"upload_documents",
]);

test("every example prompt names tools that the MCP server serves", () => {
	const namedTools = EXAMPLE_PROMPT_GROUPS.flatMap((group) =>
		group.prompts.flatMap((prompt) => prompt.tools),
	);

	expect(namedTools.filter((tool) => !RAGSON_TOOL_NAMES.has(tool))).toEqual([]);
});
