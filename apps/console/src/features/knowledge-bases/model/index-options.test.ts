import { describe, expect, it } from "vitest";
import { indexIdFor } from "./chunkers";
import { indexLabelText } from "./index-label";
import {
	DEFAULT_INDEX_OPTIONS,
	describeVectorFormats,
	embeddingSizesOf,
	estimatedFootprint,
	footprintLabel,
	type IndexOptionCatalog,
	type IndexOptions,
	optionsSuffix,
	settledOptions,
	splitIndexOptions,
} from "./index-options";

const CATALOG: IndexOptionCatalog = {
	embedding_dimensions: [
		{
			models: ["text-embedding-3-small"],
			full_size: 1536,
			sizes: [256, 512, 1024],
			documentation_url: "https://example.com",
		},
	],
	vector_formats: [
		{
			store_type: "qdrant",
			formats: [
				{ quantization: "int8", rescore: "selectable", note: null },
				{ quantization: "binary", rescore: "selectable", note: null },
			],
		},
		{
			store_type: "chroma",
			formats: [
				{ quantization: "int8", rescore: null, note: "float32 only" },
				{ quantization: "binary", rescore: null, note: "float32 only" },
			],
		},
	],
	parsers: [],
};

const EVERY_OPTION: IndexOptions = {
	parser: "docling",
	parser_model: "rapidocr",
	embedding_dimensions: 512,
	quantization: "int8",
};

const SEMANTIC = {
	chunker: "semantic",
	breakpoint_percentile: 95,
	sentence_buffer_size: 1,
	max_chunk_characters: 2000,
	chunk_context: "contextual",
	include_breadcrumb: false,
	tabular_strategy: "table_profiles",
} as const;

describe("the index id", () => {
	it("is the one the server makes", () => {
		expect(optionsSuffix(DEFAULT_INDEX_OPTIONS)).toBe("");
		expect(optionsSuffix(EVERY_OPTION)).toBe(
			"-parser-docling-rapidocr-dim-512-int8",
		);
		expect(
			optionsSuffix({
				...EVERY_OPTION,
				parser: "vision",
				parser_model: "openai/GPT-5 mini",
			}),
		).toBe("-parser-vision-openai-gpt-5-mini-dim-512-int8");
	});

	it("gives its options back as labels", () => {
		expect(splitIndexOptions("sentence-5-1-parser-llamaparse-agentic")).toEqual(
			{ chunkingId: "sentence-5-1", optionLabels: ["LlamaParse agentic"] },
		);
		expect(splitIndexOptions("recursive-1000-200")).toEqual({
			chunkingId: "recursive-1000-200",
			optionLabels: [],
		});
	});

	it("reads as one label with every option", () => {
		expect(indexLabelText(indexIdFor(SEMANTIC, EVERY_OPTION))).toBe(
			"Semantic p95 · Contextual · Docling · 512 · int8 +2",
		);
	});

	it("names the options of a default index", () => {
		expect(
			indexLabelText("default", SEMANTIC, {
				...DEFAULT_INDEX_OPTIONS,
				quantization: "int8",
			}),
		).toBe("Semantic p95 · Contextual · int8 +2");
	});
});

describe("the options of a build", () => {
	it("finds the sizes of a routed model", () => {
		expect(
			embeddingSizesOf(CATALOG, "openai/text-embedding-3-small")?.sizes,
		).toEqual([256, 512, 1024]);
		expect(embeddingSizesOf(CATALOG, "BAAI/bge-m3")).toBeUndefined();
	});

	it("keeps a choice that the model and the store can do", () => {
		const settled = settledOptions(EVERY_OPTION, {
			catalog: CATALOG,
			embeddingModel: "openai/text-embedding-3-small",
			storeType: "qdrant",
			storeName: "Qdrant",
		});
		expect(settled).toEqual({ options: EVERY_OPTION, notices: [] });
	});

	it("returns an impossible choice to its default and says so", () => {
		const { options, notices } = settledOptions(EVERY_OPTION, {
			catalog: CATALOG,
			embeddingModel: "BAAI/bge-m3",
			storeType: "chroma",
			storeName: "Chroma",
		});
		expect(options).toMatchObject({
			embedding_dimensions: null,
			quantization: "none",
			parser: "docling",
		});
		expect(notices).toEqual([
			"The vector size went back to full: BAAI/bge-m3 has no size of 512.",
			"The vector format went back to float32: Chroma can not hold int8 vectors.",
		]);
	});

	it("estimates less memory and more disk for a quantized index", () => {
		expect(estimatedFootprint(1000, 512, "none")).toEqual({
			search_memory_bytes: 2_048_000,
			disk_bytes: 2_048_000,
		});
		expect(estimatedFootprint(1000, 512, "int8")).toEqual({
			search_memory_bytes: 512_000,
			disk_bytes: 2_560_000,
		});
		expect(footprintLabel(512_000)).toBe("512 KB");
	});
});

describe("the vectors of a store", () => {
	it("names only the formats that the store can hold", () => {
		expect(describeVectorFormats(CATALOG, "qdrant")).toBe(
			"Full vectors, or int8 and binary",
		);
		expect(describeVectorFormats(CATALOG, "chroma")).toBe("Full vectors only");
	});
});
