import { expect, test } from "vitest";
import type { AgentCall, RecordMention } from "./agent-activity";
import { callSentence, recordsText, TOOL_PHRASES } from "./tool-phrases";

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

const SUPPORT_DOCS: RecordMention = {
	kind: "knowledge_base",
	record_id: "docs",
	name: "Support docs",
};

const callOf = (overrides: Partial<AgentCall>): AgentCall => ({
	call_id: "c1",
	tool: "build_index",
	state: "running",
	started_at: "2026-12-17T10:00:00Z",
	ended_at: null,
	records: [SUPPORT_DOCS],
	progress: null,
	error: null,
	waited_on_job: false,
	checked_running_job: false,
	...overrides,
});

const experiment = (name: string | null, recordId: string): RecordMention => ({
	kind: "experiment",
	record_id: recordId,
	name,
});

const index = (recordId: string): RecordMention => ({
	kind: "index",
	record_id: recordId,
	name: null,
});

test("every tool of the MCP server has a phrase", () => {
	expect(Object.keys(TOOL_PHRASES).sort()).toEqual(RAGSON_TOOL_NAMES);
});

test("a call reads its state with the names of its records", () => {
	expect(callSentence(callOf({}))).toBe("Building an index of Support docs");
	expect(callSentence(callOf({ state: "waiting" }))).toBe(
		"Waiting for the index build of Support docs",
	);
	expect(callSentence(callOf({ state: "done" }))).toBe(
		"Started an index build of Support docs",
	);
	expect(callSentence(callOf({ state: "done", waited_on_job: true }))).toBe(
		"Built an index of Support docs",
	);
	expect(callSentence(callOf({ state: "failed" }))).toBe(
		"Couldn't build an index of Support docs",
	);
});

test("a record with no name reads by its kind", () => {
	expect(
		callSentence(callOf({ tool: "get_knowledge_base", records: [] })),
	).toBe("Reading a knowledge base");
	expect(
		callSentence(callOf({ tool: "get_knowledge_base", state: "done" })),
	).toBe("Read the knowledge base Support docs");
	expect(callSentence(callOf({ tool: "get_experiment", records: [] }))).toBe(
		"Reading an experiment",
	);
});

test("an unknown tool reads as a Ragson tool", () => {
	expect(callSentence(callOf({ tool: "new_tool" }))).toBe(
		"Using a Ragson tool",
	);
});

test("a delete names two records, then counts the others", () => {
	expect(
		recordsText([experiment("Rerank", "e1"), experiment("Hybrid", "e2")]),
	).toBe("Rerank and Hybrid");
	expect(
		recordsText([
			experiment("Rerank", "e1"),
			experiment("Hybrid", "e2"),
			experiment(null, "e3"),
			experiment(null, "e4"),
		]),
	).toBe("Rerank, Hybrid and 2 more");
});

test("an index delete names the indexes, not the knowledge base that keeps them", () => {
	expect(
		callSentence(
			callOf({
				tool: "delete",
				state: "done",
				records: [SUPPORT_DOCS, index("i1"), index("i2")],
			}),
		),
	).toBe("Deleted 2 indexes");
});
