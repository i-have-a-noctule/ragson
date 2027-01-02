/**
 * The passages that the audit shows as the input of an answer.
 *
 * Catches:
 * - a cited table card that shows as no citation after the model queried its table
 * - a passage of the ranking that a search tool never gave to the model
 */
import { expect, test } from "vitest";
import type { AuditStage } from "./experiment-types";
import { stageFlow } from "./run-audit";

const stageOf = (
	kind: AuditStage["kind"],
	step: string,
	passageIds: readonly string[],
	citedIds: string[] = [],
): AuditStage => ({
	kind,
	step,
	input_queries: [],
	search_queries: [],
	root_folders: [],
	facts: [],
	dropped: [],
	cited_chunk_ids: citedIds,
	passages: passageIds.map((id, position) => ({
		chunk_id: id,
		concept_path: id,
		rank: position + 1,
		input_ranks: [],
		kept: true,
		text: id,
	})),
});

test.each([
	["query_table", ["rows"], ["card", "other", "rows"]],
	["search", ["card"], ["card"]],
])("the answer after %s reads the right passages", (tool, returned, read) => {
	const stages = [
		stageOf("retrieve", "retrieve.vector", ["card", "other"]),
		stageOf("tool_call", `answer.tool:${tool}`, returned),
		stageOf("answer", "answer.synthesize", [], ["card"]),
	];

	const flow = stageFlow(stages, 2, "How many?");

	expect(flow.input.map((item) => item.id)).toEqual(read);
	expect(flow.output.map((item) => item.id)).toEqual(["card"]);
});
