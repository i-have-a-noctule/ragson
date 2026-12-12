import { expect, test } from "vitest";
import { EXAMPLE_PROMPT_GROUPS } from "./example-prompts";

// The tool list of ragson_agent; update it when the MCP server adds or renames a tool.
const RAGSON_TOOL_NAMES = new Set([
	"ask_question",
	"build_index",
	"compare",
	"create_experiment",
	"create_testset",
	"delete",
	"edit_testset",
	"finish_draft",
	"get_catalog",
	"get_experiment",
	"get_experiment_case",
	"get_job",
	"get_knowledge_base",
	"get_status",
	"get_testset",
	"preview_chunking",
	"read_knowledge_base_file",
	"rescore_experiment",
	"save_evaluator",
	"upload_documents",
]);

test("every example prompt names tools that the MCP server serves", () => {
	const namedTools = EXAMPLE_PROMPT_GROUPS.flatMap((group) =>
		group.prompts.flatMap((prompt) => prompt.tools),
	);

	expect(namedTools.filter((tool) => !RAGSON_TOOL_NAMES.has(tool))).toEqual([]);
});
