import type { components } from "@/shared/api/schema.gen";
import { formatBytes, formatInt } from "@/shared/lib/format";

export type IndexOptions = components["schemas"]["IndexOptions"];
/** Who reads the files; null keeps the parse they already have or the text parser of each format. */
export type ParserChoice = Pick<IndexOptions, "parser" | "parser_model">;
export type IndexOptionCatalog = components["schemas"]["IndexOptionCatalog"];
export type DocumentParserInfo = components["schemas"]["DocumentParserInfo"];
export type DocumentParserName = components["schemas"]["DocumentParserName"];
export type VectorQuantization = components["schemas"]["VectorQuantization"];
export type VectorFormatChoice = components["schemas"]["VectorFormatChoice"];
export type VectorFootprint = components["schemas"]["VectorFootprint"];
type StoreType = components["schemas"]["InfrastructureType"];

export const DEFAULT_INDEX_OPTIONS: IndexOptions = {
	parser: null,
	parser_model: null,
	embedding_dimensions: null,
	quantization: "none",
};

export const DOCUMENT_PARSER_LABELS: Record<DocumentParserName, string> = {
	text_layer: "Text layer",
	docling: "Docling",
	vision: "Vision",
	mistral_ocr: "Mistral OCR",
	llamaparse: "LlamaParse",
	azure_document_intelligence: "Azure Document Intelligence",
};

export const VECTOR_FORMAT_LABELS: Record<VectorQuantization, string> = {
	none: "float32",
	int8: "int8",
	binary: "binary",
};

// The model of a parser that has one choice or a usual one says nothing in a label.
const UNSAID_PARSER_MODELS: ReadonlySet<string> = new Set([
	"rapidocr",
	"mistral-ocr-latest",
	"prebuilt-layout",
]);

const PARSER_MARK = "-parser-";
const QUANTIZED_SUFFIX = /-(int8|binary)$/;
const DIMENSIONS_SUFFIX = /-dim-(\d+)$/;
const UNSAFE_INDEX_ID_CHARACTERS = /[^a-z0-9.]+/g;

// Mirrors _index_id_part and _options_suffix in
// apps/server/src/ragson_server/application/indexes/service.py.
const indexIdPart = (text: string) =>
	text
		.toLowerCase()
		.replace(UNSAFE_INDEX_ID_CHARACTERS, "-")
		.replace(/^-+|-+$/g, "");

export function optionsSuffix(options: IndexOptions): string {
	return [
		options.parser ? `${PARSER_MARK}${indexIdPart(options.parser)}` : "",
		options.parser_model ? `-${indexIdPart(options.parser_model)}` : "",
		options.embedding_dimensions ? `-dim-${options.embedding_dimensions}` : "",
		options.quantization === "none" ? "" : `-${options.quantization}`,
	].join("");
}

// The longest part first, so no parser is read as the start of another one.
const PARSER_ID_PARTS = Object.entries(DOCUMENT_PARSER_LABELS)
	.map(([parser, label]) => ({ part: indexIdPart(parser), label }))
	.sort((first, second) => second.part.length - first.part.length);

function parserLabelOf(parserPart: string): string {
	const known = PARSER_ID_PARTS.find(
		({ part }) => parserPart === part || parserPart.startsWith(`${part}-`),
	);
	if (!known) return parserPart;
	const model = parserPart.slice(known.part.length + 1);
	return model && !UNSAID_PARSER_MODELS.has(model)
		? `${known.label} ${model}`
		: known.label;
}

/** Takes the options off the end of an index id: the format, the size, then the parser. */
export function splitIndexOptions(indexId: string): {
	chunkingId: string;
	optionLabels: string[];
} {
	const optionLabels: string[] = [];
	let rest = indexId;
	const quantized = rest.match(QUANTIZED_SUFFIX);
	if (quantized) {
		optionLabels.unshift(quantized[1]);
		rest = rest.slice(0, quantized.index);
	}
	const shortened = rest.match(DIMENSIONS_SUFFIX);
	if (shortened) {
		optionLabels.unshift(shortened[1]);
		rest = rest.slice(0, shortened.index);
	}
	const parserStart = rest.indexOf(PARSER_MARK);
	if (parserStart >= 0) {
		optionLabels.unshift(
			parserLabelOf(rest.slice(parserStart + PARSER_MARK.length)),
		);
		rest = rest.slice(0, parserStart);
	}
	return { chunkingId: rest, optionLabels };
}

export function describeParser(options: IndexOptions): string {
	if (!options.parser) return "Knowledge base parse";
	const label = DOCUMENT_PARSER_LABELS[options.parser];
	return options.parser_model ? `${label}, ${options.parser_model}` : label;
}

/** The vector sizes of an embedding model, found under any routing prefix; undefined when it has one size. */
export function embeddingSizesOf(
	catalog: IndexOptionCatalog | undefined,
	model: string | null | undefined,
) {
	const modelName = model?.split("/").at(-1)?.toLowerCase();
	if (!modelName) return undefined;
	return catalog?.embedding_dimensions.find((choices) =>
		choices.models.includes(modelName),
	);
}

export const vectorFormatsOf = (
	catalog: IndexOptionCatalog | undefined,
	storeType: StoreType | null | undefined,
): readonly VectorFormatChoice[] =>
	catalog?.vector_formats.find((formats) => formats.store_type === storeType)
		?.formats ?? [];

/** The vectors a store can hold, in a few words. */
export function describeVectorFormats(
	catalog: IndexOptionCatalog | undefined,
	storeType: StoreType,
): string {
	const smaller = vectorFormatsOf(catalog, storeType)
		.filter((format) => format.quantization !== "none" && format.rescore)
		.map((format) => VECTOR_FORMAT_LABELS[format.quantization]);
	return smaller.length > 0
		? `Full vectors, or ${smaller.join(" and ")}`
		: "Full vectors only";
}

export interface SettledOptions {
	options: IndexOptions;
	/** What went back to its default, because the new model or store can not do it. */
	notices: string[];
}

/** The options that the chosen model and store can build. Nothing is dropped while the catalog loads. */
export function settledOptions(
	chosen: IndexOptions,
	{
		catalog,
		embeddingModel,
		storeType,
		storeName,
	}: {
		catalog: IndexOptionCatalog | undefined;
		embeddingModel: string | null | undefined;
		storeType: StoreType | null | undefined;
		storeName: string | null | undefined;
	},
): SettledOptions {
	if (!catalog) return { options: chosen, notices: [] };
	const notices: string[] = [];
	const options = { ...chosen };
	const size = chosen.embedding_dimensions;
	if (
		size &&
		!embeddingSizesOf(catalog, embeddingModel)?.sizes.includes(size)
	) {
		options.embedding_dimensions = null;
		notices.push(
			`The vector size went back to full: ${embeddingModel ?? "this model"} has no size of ${formatInt(size)}.`,
		);
	}
	const format = vectorFormatsOf(catalog, storeType).find(
		(choice) => choice.quantization === chosen.quantization,
	);
	if (chosen.quantization !== "none" && !format?.rescore) {
		options.quantization = "none";
		notices.push(
			`The vector format went back to float32: ${storeName ?? "this store"} can not hold ${VECTOR_FORMAT_LABELS[chosen.quantization]} vectors.`,
		);
	}
	return { options, notices };
}

const BYTES_PER_KILOBYTE = 1000;
const BYTES_PER_MEGABYTE = 1_000_000;

/** Vectors of a small knowledge base take less than a megabyte. */
export const footprintLabel = (byteCount: number): string =>
	byteCount < BYTES_PER_MEGABYTE
		? `${formatInt(Math.max(1, Math.round(byteCount / BYTES_PER_KILOBYTE)))} KB`
		: formatBytes(byteCount);

export const describeFootprint = (footprint: VectorFootprint): string =>
	`~${footprintLabel(footprint.search_memory_bytes)} memory · ~${footprintLabel(footprint.disk_bytes)} disk`;

const BITS_PER_NUMBER: Record<VectorQuantization, number> = {
	none: 32,
	int8: 8,
	binary: 1,
};
const BITS_PER_BYTE = 8;

/** Mirrors estimated_footprint in ragson_sdk/vector_stores/footprint.py, for an index that is not built yet. */
export function estimatedFootprint(
	chunks: number,
	dimensions: number,
	quantization: VectorQuantization,
): VectorFootprint {
	const bytesAt = (format: VectorQuantization) =>
		Math.floor((chunks * dimensions * BITS_PER_NUMBER[format]) / BITS_PER_BYTE);
	const searchMemoryBytes = bytesAt(quantization);
	return {
		search_memory_bytes: searchMemoryBytes,
		disk_bytes:
			bytesAt("none") + (quantization === "none" ? 0 : searchMemoryBytes),
	};
}
