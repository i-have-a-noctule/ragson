import { expect, it } from "vitest";
import type { IndexOptionCatalog } from "@/features/knowledge-bases";
import { rescoreControlOf } from "./rescore-setting";

const catalog: IndexOptionCatalog = {
	embedding_dimensions: [],
	parsers: [],
	vector_formats: [
		{
			store_type: "qdrant",
			formats: [{ quantization: "int8", rescore: "selectable", note: null }],
		},
		{
			store_type: "weaviate",
			formats: [{ quantization: "int8", rescore: "always", note: null }],
		},
	],
};
const int8 = { options: { quantization: "int8" as const } };

it("is a choice only on a quantized index whose store lets a search choose", () => {
	expect(
		rescoreControlOf({ ...int8, vector_store_type: "qdrant" }, catalog),
	).toBe("selectable");
	expect(
		rescoreControlOf({ ...int8, vector_store_type: "weaviate" }, catalog),
	).toBe("always");
});

it("never shows for a float32 index or an unknown one", () => {
	expect(
		rescoreControlOf(
			{ options: { quantization: "none" }, vector_store_type: "qdrant" },
			catalog,
		),
	).toBeNull();
	expect(rescoreControlOf(undefined, catalog)).toBeNull();
});
