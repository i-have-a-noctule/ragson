import { expect, test } from "vitest";

import {
	chunkerLabelOf,
	chunkerRecommendationOf,
	describeChunkingSettings,
} from "./chunkers";

const index = {
	knowledge_base_id: "handbook",
	index_id: "default",
	is_default: true,
	uses_current_embedding_model: true,
	vector_store_connection_id: "builtin:chroma",
	vector_store_name: "Chroma",
	options: { quantization: "none" },
	vector_store_type: "chroma",
	in_default_vector_store: true,
	status: "ready",
	chunks: 0,
} as const;

test("names the chunker of an index, or says it was not recorded", () => {
	expect(chunkerLabelOf({ ...index, chunker: "semantic" })).toBe("Semantic");
	expect(chunkerLabelOf(index)).toBe("Not recorded");
});

test("describes the settings of a chunking without its chunker name", () => {
	const shared = {
		include_breadcrumb: false,
		tabular_strategy: "table_profiles",
		chunk_context: "none",
	} as const;
	expect(
		describeChunkingSettings({
			...shared,
			chunker: "recursive",
			chunk_size: 1000,
			chunk_overlap: 200,
		}),
	).toBe("1,000 characters, 200 overlap");
	expect(describeChunkingSettings({ ...shared, chunker: "whole_doc" })).toBe(
		"",
	);
});

test("an imported bundle starts on its Markdown headings", () => {
	expect(chunkerRecommendationOf("imported")).toEqual({
		chunker: "markdown_headings",
		label: "Recommended for OKF bundles",
	});
	expect(chunkerRecommendationOf("uploaded")).toBeNull();
});
