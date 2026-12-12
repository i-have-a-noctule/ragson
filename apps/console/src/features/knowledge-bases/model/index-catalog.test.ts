import { expect, test } from "vitest";

import {
	canMakeDefault,
	defaultIndexOfActiveStore,
	indexDescriptionsFor,
	indexRowKey,
	isAnyIndexBuilding,
	isCurrentDefault,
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

test("only a ready index of the current model can become the default", () => {
	const current = {
		...index("handbook", "recursive-800-100"),
		uses_current_embedding_model: true,
	};
	expect(canMakeDefault(current)).toBe(true);
	expect(
		canMakeDefault({ ...current, uses_current_embedding_model: false }),
	).toBe(false);
	expect(canMakeDefault({ ...current, is_default: true })).toBe(false);
	expect(canMakeDefault({ ...current, status: "building" })).toBe(false);
});

test("the current default is the default of the current model", () => {
	const defaultIndex = { ...index("handbook", "default"), is_default: true };
	expect(
		isCurrentDefault({ ...defaultIndex, uses_current_embedding_model: true }),
	).toBe(true);
	expect(isCurrentDefault(defaultIndex)).toBe(false);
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
