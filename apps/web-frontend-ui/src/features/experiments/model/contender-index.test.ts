import { expect, test } from "vitest";

import type { IndexInfo } from "@/features/knowledge-bases";
import type { ContenderDraft } from "./contender-draft";
import {
	contenderEmbeddingModel,
	contenderIndexChoices,
	withIndexChoice,
} from "./contender-index";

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
		[index({ embedding_model: LARGE })],
		SHARED,
		[connection("env:openrouter", "openrouter")],
	);

	const picked = withIndexChoice(contender, large);

	expect(picked.indexId).toBe("default");
	expect(contenderEmbeddingModel(picked, SHARED)).toBe(LARGE);
	expect(contenderEmbeddingModel(contender, SHARED)).toBe(SMALL);
});
