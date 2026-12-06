import { expect, test } from "vitest";

import type { RAGResult, RetrievedChunk } from "./run-types";
import {
	appearanceIn,
	buildWalkthrough,
	toolArgumentsText,
} from "./run-walkthrough";

const chunk = (chunkId: string, score: number): RetrievedChunk => ({
	chunk_id: chunkId,
	concept: {
		is_stale: false,
		source_ids: [],
		status: "stable",
		tags: [],
		trust_tier: "unverified",
	},
	concept_path: `${chunkId}.md`,
	content_hash: "hash",
	heading_path: null,
	knowledge_base_id: "docs",
	ordinal: 0,
	score,
	signals: { ranking_fallback: false },
	text: `text of ${chunkId}`,
});

const result: RAGResult = {
	strategy: "simple",
	query: "What is RRF?",
	knowledge_base_ids: ["docs"],
	index_id: "default",
	answer: "Fusion merges rankings [cited.md].",
	chunks: [chunk("cited", 0.9), chunk("uncited", 0.8)],
	trace: [],
	token_usage: { prompt_tokens: 1, completion_tokens: 1, model_calls: 1 },
	latency_ms: 100,
	latency_breakdown: { vector_search: 60, answer_generation: 30 },
	model: "gpt",
	providers_used: [],
	created_at: "2026-01-01T00:00:00Z",
};

const walkthrough = buildWalkthrough(result);

test("buildWalkthrough walks a simple search from question to cited answer", () => {
	expect(walkthrough.stages.map((stage) => stage.kind)).toEqual([
		"question",
		"search",
		"context",
		"answer",
	]);
	const searchStage = walkthrough.stages[1];
	expect(searchStage.nodeLabel).toBe("Vector search");
	expect(searchStage.durationMs).toBe(60);
	expect(searchStage.lists[0].entries.map((entry) => entry.passageId)).toEqual([
		"cited",
		"uncited",
	]);
	expect(
		searchStage.lists[0].entries.every((entry) => entry.outcome === "kept"),
	).toBe(true);
	expect(walkthrough.passages.get("cited")?.conceptPath).toBe("cited.md");
});

test("appearanceIn reports rank in a list, absence, and citation in the answer", () => {
	const [questionStage, searchStage, , answerStage] = walkthrough.stages;
	const citedPassage = walkthrough.passages.get("cited");
	expect(appearanceIn(searchStage, 1, "cited", citedPassage).summary).toMatch(
		/#1/,
	);
	expect(
		appearanceIn(searchStage, 1, "missing", walkthrough.passages.get("missing"))
			.outcome,
	).toBe("absent");
	expect(appearanceIn(questionStage, 0, "cited", citedPassage).summary).toBe(
		"not here",
	);
	expect(appearanceIn(answerStage, 3, "cited", citedPassage)).toMatchObject({
		summary: "cited",
		outcome: "kept",
	});
	expect(
		appearanceIn(
			answerStage,
			3,
			"uncited",
			walkthrough.passages.get("uncited"),
		),
	).toMatchObject({ summary: "not cited", outcome: "absent" });
});

test("toolArgumentsText shows the file name of a read and the SQL of a query", () => {
	expect(toolArgumentsText({ file_name: "q3-sales-review.pptx" })).toBe(
		"q3-sales-review.pptx",
	);
	expect(
		toolArgumentsText({
			table_id: "travel",
			sql: "SELECT SUM(amount_usd) FROM travel",
		}),
	).toBe("SELECT SUM(amount_usd) FROM travel");
	expect(toolArgumentsText({ depth: 2 })).toBe("2");
});

test("a query_table call shows its SQL and its result rows", () => {
	const agenticRun = buildWalkthrough({
		...result,
		strategy: "agentic",
		trace: [
			{
				step: "agent.tool:query_table",
				latency_ms: 4,
				detail: {
					arguments: { table_id: "travel", sql: "SELECT COUNT(*) FROM travel" },
					result: "| total |\n| --- |\n| 150 |",
				},
			},
		],
	});
	const toolStage = agenticRun.stages.find((stage) => stage.kind === "tool");
	expect(toolStage?.caption).toBe(
		"The agent queries a table: SELECT COUNT(*) FROM travel",
	);
	expect(toolStage?.toolCall?.resultLines).toContain("| 150 |");
});
