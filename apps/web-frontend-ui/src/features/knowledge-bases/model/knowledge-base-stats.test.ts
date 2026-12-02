import { expect, test } from "vitest";

import { indexBlocker, knowledgeBaseStats } from "./knowledge-base-stats";
import type { KnowledgeBaseInfo } from "./knowledge-base-types";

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

const baseOf = (
	id: string,
	ingested: boolean,
	origin: KnowledgeBaseInfo["origin"],
): KnowledgeBaseInfo => ({
	id,
	ingested,
	origin,
	name: null,
	description: null,
	documents: 1,
	chunks: 0,
	embedding_model: null,
	last_ingested_at: null,
	last_ingestion_error: null,
});

test("counts unindexed bases and continues the first one the user owns", () => {
	const blocker = indexBlocker([
		baseOf("seed", false, "built_in"),
		baseOf("ready", true, "uploaded"),
		baseOf("handbook", false, "uploaded"),
	]);
	expect(blocker.unindexedCount).toBe(2);
	expect(blocker.continueWith?.id).toBe("handbook");
});

test("reports no blocker when every base has an index", () => {
	expect(indexBlocker([baseOf("ready", true, "imported")])).toEqual({
		unindexedCount: 0,
		continueWith: undefined,
	});
});
