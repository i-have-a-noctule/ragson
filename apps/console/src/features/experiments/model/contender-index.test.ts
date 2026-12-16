import { expect, test } from "vitest";
import type { IndexInfo } from "@/features/knowledge-bases";
import type { ContenderDraft } from "./contender-draft";
import {
	contenderEmbeddingModel,
	contenderIndexChoices,
	contenderIndexValue,
	withIndexChoice,
} from "./contender-index";
import { WHOLE_INDEX } from "./contender-scope";

const SMALL = "openai/text-embedding-3-small";
const LARGE = "openai/text-embedding-3-large";
const SHARED = { connection_id: "env:openrouter", model: SMALL };

const index = (overrides: Partial<IndexInfo>): IndexInfo => ({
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
	chunks: 150,
	embedding_model: SMALL,
	embedding_provider_type: "openrouter",
	...overrides,
});

const connection = (connectionId: string, providerType: string) => ({
	connection_id: connectionId,
	provider_type: providerType,
	enabled_capabilities: ["embedding"],
});

const contender: ContenderDraft = {
	contenderId: "contender-1",
	name: null,
	strategy: "simple",
	indexId: "default",
	parameters: {},
	enrichment: {},
	languageModel: null,
	enrichmentModel: null,
	embeddingModel: null,
	routingModel: null,
	rerankDecisionModel: null,
	vectorStore: null,
	answerApproach: null,
	scope: WHOLE_INDEX,
};

test("each ready index is one choice with its embedding model, the shared model first", () => {
	const choices = contenderIndexChoices(
		[
			index({ embedding_model: LARGE }),
			index({ index_id: "recursive-800-100", status: "building" }),
			index({ index_id: "recursive-400-50" }),
			index({}),
		],
		SHARED,
		[
			connection("builtin:local", "local"),
			connection("env:openrouter", "openrouter"),
		],
	);

	expect(
		choices.map((choice) => [
			choice.indexId,
			choice.embeddingModel,
			choice.embedding,
		]),
	).toEqual([
		["recursive-400-50", SMALL, null],
		["default", SMALL, null],
		["default", LARGE, { connection_id: "env:openrouter", model: LARGE }],
	]);
});

test("an index whose provider has no embedding connection cannot be served", () => {
	const [choice] = contenderIndexChoices(
		[index({ embedding_model: "bge-m3", embedding_provider_type: "local" })],
		SHARED,
		[connection("env:openrouter", "openrouter")],
	);

	expect(choice.embedding).toBeUndefined();
});

test("picking an index sets the index and its embedding model together", () => {
	const [large] = contenderIndexChoices(
		[index({ embedding_model: LARGE, is_default: false })],
		SHARED,
		[connection("env:openrouter", "openrouter")],
	);

	const picked = withIndexChoice(contender, large);

	expect(picked.indexId).toBe("default");
	expect(contenderEmbeddingModel(picked, SHARED)).toBe(LARGE);
	expect(contenderEmbeddingModel(contender, SHARED)).toBe(SMALL);
});

test("the same index in two vector stores is two choices, and the default store is no change", () => {
	const choices = contenderIndexChoices(
		[
			index({ is_default: false }),
			index({
				is_default: false,
				vector_store_connection_id: "env:pgvector",
				vector_store_name: "pgvector local",
				options: { quantization: "none" },
				vector_store_type: "pgvector",
				in_default_vector_store: false,
			}),
		],
		SHARED,
		[connection("env:openrouter", "openrouter")],
	);
	expect(
		choices.map((choice) => [
			choice.indexId,
			choice.embeddingModel,
			choice.vectorStoreName,
		]),
	).toEqual([
		["default", SMALL, "Chroma"],
		["default", SMALL, "pgvector local"],
	]);
	const [inChroma, inPgvector] = choices;

	const pickedPgvector = withIndexChoice(contender, inPgvector);
	expect(pickedPgvector.vectorStore).toEqual({
		connectionId: "env:pgvector",
		name: "pgvector local",
	});
	expect(contenderIndexValue(pickedPgvector, SMALL, choices)).toBe(
		inPgvector.value,
	);

	const pickedChroma = withIndexChoice(pickedPgvector, inChroma);
	expect(pickedChroma.vectorStore).toBeNull();
	expect(contenderIndexValue(pickedChroma, SMALL, choices)).toBe(
		inChroma.value,
	);
});

test("a contender that picks no index holds the default index, whatever its model and store", () => {
	const choices = contenderIndexChoices(
		[
			index({ is_default: false }),
			index({
				index_id: "default",
				embedding_model: LARGE,
				vector_store_connection_id: "env:lancedb",
				vector_store_name: "LanceDB",
				options: { quantization: "none" },
				vector_store_type: "lancedb",
				in_default_vector_store: false,
			}),
		],
		SHARED,
		[connection("env:openrouter", "openrouter")],
	);
	const theDefault = choices.find((choice) => choice.isDefault);
	const smallDefault = choices.find((choice) => !choice.isDefault);
	if (!theDefault || !smallDefault) throw new Error("expected both choices");

	expect(contenderIndexValue(contender, SMALL, choices)).toBe(theDefault.value);

	const pickedSmall = withIndexChoice(contender, smallDefault);
	expect(contenderIndexValue(pickedSmall, SMALL, choices)).not.toBe(
		theDefault.value,
	);
	expect(withIndexChoice(pickedSmall, theDefault)).toEqual(contender);
});
