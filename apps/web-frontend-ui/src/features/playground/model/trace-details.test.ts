import { expect, test } from "vitest";

import { detailChunks, detailRecord } from "./trace-details";

const passage = {
	chunk_id: "c1",
	concept_path: "a.md",
	text: "Alpha",
	score: 0.5,
	signals: {},
	concept: {},
};

test("reads a passage list only when every item is a passage", () => {
	const step = {
		step: "retrieve.vector",
		latency_ms: 1,
		detail: { chunks: [passage] },
	};
	expect(detailChunks(step, "chunks")).toEqual([passage]);
	expect(detailChunks(step, "missing")).toBeNull();
	expect(
		detailChunks(
			{ ...step, detail: { chunks: [passage, { chunk_id: 1 }] } },
			"chunks",
		),
	).toBeNull();
	expect(detailChunks(undefined, "chunks")).toBeNull();
});

test("reads an object detail or falls back to an empty one", () => {
	const step = {
		step: "agent.tool:search",
		latency_ms: 1,
		detail: { arguments: { query: "pto" }, result: "text" },
	};
	expect(detailRecord(step, "arguments")).toEqual({ query: "pto" });
	expect(detailRecord(step, "result")).toEqual({});
});
