import { expect, test } from "vitest";

import {
	indexDescriptionsFor,
	indexHealthRows,
	isAnyIndexBuilding,
	selectableIndexes,
} from "./index-catalog";
import type {
	IndexCatalog,
	IndexInfo,
	KnowledgeBaseInfo,
} from "./knowledge-base-types";

const index = (
	knowledgeBaseId: string,
	indexId: string,
	status: IndexInfo["status"] = "ready",
): IndexInfo => ({
	knowledge_base_id: knowledgeBaseId,
	index_id: indexId,
	is_default: indexId === "default",
	status,
	chunks: 10,
	chunker: "whole_doc",
	chunking: { chunker: "whole_doc" },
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

test("lists every index in knowledge base order for the health table", () => {
	const knowledgeBaseNamed = (id: string): KnowledgeBaseInfo => ({
		id,
		name: null,
		description: null,
		origin: "uploaded",
		ingested: true,
		documents: 1,
		chunks: 10,
		embedding_model: null,
		last_ingested_at: null,
		last_ingestion_error: null,
	});
	expect(
		indexHealthRows(
			[knowledgeBaseNamed("wiki"), knowledgeBaseNamed("empty")],
			catalog,
		).map((row) => `${row.knowledgeBase.id}/${row.index.index_id}`),
	).toEqual(["wiki/default", "wiki/whole-doc"]);
});
