import { expect, test } from "vitest";

import { chunkerLabelOf } from "./chunkers";

const index = {
	knowledge_base_id: "handbook",
	index_id: "default",
	is_default: true,
	uses_current_embedding_model: true,
	vector_store_connection_id: "builtin:chroma",
	vector_store_name: "Chroma",
	vector_store_type: "chroma",
	in_default_vector_store: true,
	status: "ready",
	chunks: 0,
} as const;

test("names the chunker of an index, or says it was not recorded", () => {
	expect(chunkerLabelOf({ ...index, chunker: "semantic" })).toBe("Semantic");
	expect(chunkerLabelOf(index)).toBe("Not recorded");
});
