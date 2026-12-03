import { expect, test } from "vitest";

import { knowledgeBaseStats } from "./knowledge-base-stats";

test("sums documents and chunks and counts indexed and failed bases", () => {
	expect(
		knowledgeBaseStats([
			{
				ingested: true,
				documents: 10,
				chunks: 120,
				last_ingestion_error: null,
			},
			{ ingested: false, documents: 4, chunks: 0, last_ingestion_error: null },
			{
				ingested: true,
				documents: 2,
				chunks: 30,
				last_ingestion_error: "boom",
			},
		]),
	).toEqual({ total: 3, indexed: 2, documents: 16, chunks: 150, failed: 1 });
});

test("returns zeros for no knowledge bases", () => {
	expect(knowledgeBaseStats([]).total).toBe(0);
});
