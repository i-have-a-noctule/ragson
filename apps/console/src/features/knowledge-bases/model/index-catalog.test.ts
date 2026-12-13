import { expect, test } from "vitest";

import {
	canMakeDefault,
	defaultIndexChoices,
	defaultIndexOfActiveStore,
	indexDescriptionsFor,
	indexRowKey,
	isAnyIndexBuilding,
	isCurrentDefault,
	lacksDefaultIndex,
	selectableIndexes,
} from "./index-catalog";
import type { IndexCatalog, IndexInfo } from "./knowledge-base-types";

const index = (
	knowledgeBaseId: string,
	indexId: string,
	status: IndexInfo["status"] = "ready",
): IndexInfo => ({
	knowledge_base_id: knowledgeBaseId,
	index_id: indexId,
	is_default: indexId === "default",
	uses_current_embedding_model: false,
	vector_store_connection_id: "builtin:chroma",
	vector_store_name: "Chroma",
	vector_store_type: "chroma",
	in_default_vector_store: true,
	status,
	chunks: 10,
	chunker: "whole_doc",
	chunking: {
		chunker: "whole_doc",
		include_breadcrumb: false,
		tabular_strategy: "table_profiles",
		chunk_context: "none",
	},
});

const catalog: IndexCatalog = {
	knowledgeBaseIds: ["docs", "wiki"],
	indexesByKnowledgeBase: new Map([
		["docs", [index("docs", "default"), index("docs", "whole-doc")]],
		[
			"wiki",
			[index("wiki", "default"), index("wiki", "whole-doc", "building")],
		],
	]),
	loadErrorsByKnowledgeBase: new Map(),
};

test("offers only indexes every selected knowledge base has ready", () => {
	expect(
		selectableIndexes(catalog, ["docs", "wiki"]).map(
			(option) => option.indexId,
		),
	).toEqual(["default"]);
	expect(
		selectableIndexes(catalog, ["docs"]).map((option) => option.indexId),
	).toEqual(["default", "whole-doc"]);
	expect(selectableIndexes(catalog, [])).toEqual([]);
});

test("describes indexes and notices a build in progress", () => {
	expect(indexDescriptionsFor(catalog, ["docs"])).toEqual({
		default: "Whole document",
		"whole-doc": "Whole document",
	});
	expect(isAnyIndexBuilding(catalog)).toBe(true);
});

test("keys the same index id apart per embedding model", () => {
	const small = { ...index("handbook", "default"), embedding_model: "small" };
	const large = { ...index("handbook", "default"), embedding_model: "large" };
	expect(indexRowKey(small)).toBe("small#default@builtin:chroma");
	expect(indexRowKey(small)).not.toBe(indexRowKey(large));
});

test("any ready index that is not the default can become the default, in any store and model", () => {
	const otherModel = {
		...index("handbook", "recursive-800-100"),
		vector_store_connection_id: "env:lancedb",
		in_default_vector_store: false,
	};
	expect(canMakeDefault(otherModel)).toBe(true);
	expect(canMakeDefault({ ...otherModel, is_default: true })).toBe(false);
	expect(canMakeDefault({ ...otherModel, status: "building" })).toBe(false);
});

test("the current default is the one index the server marks, whatever its model", () => {
	const defaultIndex = { ...index("handbook", "default"), is_default: true };
	expect(isCurrentDefault(defaultIndex)).toBe(true);
	expect(isCurrentDefault({ ...defaultIndex, is_default: false })).toBe(false);
});

test("the default index drawer lists every ready index, the default first", () => {
	const otherStore = {
		...index("handbook", "recursive-500-200"),
		embedding_model: "BAAI/bge-small-en-v1.5",
		vector_store_connection_id: "env:lancedb",
		in_default_vector_store: false,
	};
	const building = index("handbook", "whole-doc", "building");
	const theDefault = index("handbook", "default");

	expect(
		defaultIndexChoices([otherStore, building, theDefault]).map(
			(choice) => choice.index_id,
		),
	).toEqual(["default", "recursive-500-200"]);
	expect(defaultIndexChoices([building])).toEqual([]);
});

test("ready indexes without a ready default lack a default index", () => {
	const named = index("handbook", "recursive-500-200");
	expect(lacksDefaultIndex([named])).toBe(true);
	expect(lacksDefaultIndex([named, index("handbook", "default")])).toBe(false);
	expect(lacksDefaultIndex([index("handbook", "whole-doc", "building")])).toBe(
		false,
	);
	expect(lacksDefaultIndex([])).toBe(false);
});

test("the index builder replaces the default of the active store, not of another store", () => {
	const otherStoreDefault = {
		...index("docs", "default"),
		vector_store_connection_id: "env:qdrant",
		in_default_vector_store: false,
	};
	const activeStoreVariant = index("docs", "whole-doc");

	expect(
		defaultIndexOfActiveStore([otherStoreDefault, activeStoreVariant]),
	).toBeUndefined();
	expect(
		defaultIndexOfActiveStore([otherStoreDefault, index("docs", "default")])
			?.vector_store_connection_id,
	).toBe("builtin:chroma");
});
