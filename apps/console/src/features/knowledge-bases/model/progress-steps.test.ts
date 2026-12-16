import { expect, test } from "vitest";

import {
	indexBuildPercent,
	isWaitingForProviderBatch,
	knowledgeBaseProgressCaption,
} from "./progress-steps";

test("labels bundle and index steps with their counts", () => {
	expect(
		knowledgeBaseProgressCaption({ step: "cataloguing", done: 2, total: 5 }),
	).toBe("Cataloguing files · 2 / 5");
	expect(
		knowledgeBaseProgressCaption({ step: "linking", done: 1, total: 1 }),
	).toBe("Linking concepts");
	expect(
		knowledgeBaseProgressCaption({ step: "converting", done: 0, total: 3 }),
	).toBe("Converting documents · 0 / 3");
	expect(
		knowledgeBaseProgressCaption({
			step: "chunk_context",
			done: 3,
			total: 412,
		}),
	).toBe("Writing chunk contexts · 3 / 412");
});

test("index build progress keeps advancing from the parses and tables to linking", () => {
	expect(indexBuildPercent(undefined)).toBeNull();
	expect(indexBuildPercent({ step: "parsing", done: 0, total: 1 })).toBe(0);
	expect(
		indexBuildPercent({ step: "converting", done: 0, total: 1 }),
	).toBeCloseTo(100 / 8);
	expect(
		indexBuildPercent({ step: "profiling_tables", done: 1, total: 1 }),
	).toBeCloseTo((100 * 3) / 8);
	expect(
		indexBuildPercent({ step: "chunking", done: 0, total: 10 }),
	).toBeCloseTo((100 * 3) / 8);
	expect(
		indexBuildPercent({ step: "chunk_context", done: 5, total: 10 }),
	).toBeCloseTo((100 * 4.5) / 8);
	expect(
		indexBuildPercent({ step: "embedding_batch", done: 5, total: 10 }),
	).toBeCloseTo((100 * 5.5) / 8);
	expect(
		indexBuildPercent({ step: "embedding", done: 0, total: 10 }),
	).toBeCloseTo((100 * 6) / 8);
	expect(indexBuildPercent({ step: "linking", done: 0, total: 0 })).toBe(100);
});

test("the provider batch wait gets its own label and messages", () => {
	expect(
		knowledgeBaseProgressCaption({
			step: "embedding_batch",
			done: 1900,
			total: 4812,
		}),
	).toBe("Waiting for the provider batch · 1,900 / 4,812");
	expect(
		isWaitingForProviderBatch({ step: "embedding_batch", done: 0, total: 1 }),
	).toBe(true);
	expect(
		isWaitingForProviderBatch({ step: "embedding", done: 0, total: 1 }),
	).toBe(false);
});
