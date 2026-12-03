import { expect, test } from "vitest";

import { chunkerLabelOf } from "./chunkers";

const index = {
	knowledge_base_id: "handbook",
	index_id: "default",
	is_default: true,
	status: "ready",
	chunks: 0,
} as const;

test("names the chunker of an index, or says it was not recorded", () => {
	expect(chunkerLabelOf({ ...index, chunker: "semantic" })).toBe("Semantic");
	expect(chunkerLabelOf(index)).toBe("Not recorded");
});
