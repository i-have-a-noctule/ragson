import { expect, test } from "vitest";

import { describeIngestionReport } from "./ingestion-summary";
import type { IngestionReport } from "./knowledge-base-types";

const report: IngestionReport = {
	knowledge_base_id: "team_handbook",
	index_id: "default",
	options: { quantization: "none" },
	concepts: 1204,
	chunks_total: 5310,
	chunks_upserted: 5310,
	chunks_unchanged: 0,
	chunks_deleted: 0,
	average_chunk_characters: 812.6,
	concepts_deleted_from_graph: 0,
	edges_created: 88,
	edges_skipped_broken: 2,
	embedding_model: "text-embedding-3-small",
	chunker: "recursive",
	chunking: {
		chunker: "recursive",
		chunk_size: 1000,
		chunk_overlap: 150,
		include_breadcrumb: false,
		tabular_strategy: "table_profiles",
		chunk_context: "none",
	},
	ingested_at: "2026-10-23T09:30:00Z",
	duration_ms: 4200,
	rebuilt: false,
	skipped_unchanged: false,
	usage: {
		prompt_tokens: 0,
		completion_tokens: 0,
		cached_prompt_tokens: 0,
		cost_usd: null,
		calls: 0,
	},
};

test("an ingestion report reads as labelled facts", () => {
	const facts = describeIngestionReport(report);
	expect(facts.map((fact) => fact.label)).toEqual([
		"Concepts",
		"Chunks",
		"Average chunk",
		"Graph edges",
		"Embedding model",
		"Chunking",
		"Ingested",
	]);
	const factValue = (label: string) =>
		facts.find((fact) => fact.label === label)?.value;
	expect(factValue("Concepts")).toBe("1,204");
	expect(factValue("Chunks")).toBe("5,310");
	expect(factValue("Average chunk")).toBe("813 characters");
	expect(factValue("Embedding model")).toBe("text-embedding-3-small");
	expect(factValue("Chunking")).toContain("1,000 characters");
});
