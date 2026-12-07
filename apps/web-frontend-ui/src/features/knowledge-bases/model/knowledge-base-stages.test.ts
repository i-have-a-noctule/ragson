import { expect, test } from "vitest";
import {
	knowledgeBasesByStage,
	knowledgeBasesSearchSchema,
	openingStage,
} from "./knowledge-base-stages";
import type {
	IndexCatalog,
	IndexInfo,
	KnowledgeBaseInfo,
} from "./knowledge-base-types";

const baseOf = (
	id: string,
	overrides: Partial<KnowledgeBaseInfo> = {},
): KnowledgeBaseInfo => ({
	id,
	name: null,
	description: null,
	origin: "uploaded",
	ingested: true,
	documents: 4,
	chunks: 12,
	embedding_model: null,
	last_ingested_at: null,
	last_ingestion_error: null,
	source_files: [],
	text_language: "english",
	...overrides,
});

const indexOf = (
	knowledgeBaseId: string,
	status: IndexInfo["status"],
): IndexInfo => ({
	index_id: "default",
	knowledge_base_id: knowledgeBaseId,
	is_default: true,
	status,
	chunks: 12,
	chunker: "fixed_size",
});

const catalogOf = (indexes: IndexInfo[]): IndexCatalog => ({
	knowledgeBaseIds: indexes.map((index) => index.knowledge_base_id),
	indexesByKnowledgeBase: new Map(
		indexes.map((index) => [index.knowledge_base_id, [index]]),
	),
	loadErrorsByKnowledgeBase: new Map(),
});

test("puts each knowledge base in the tab of its state", () => {
	const groups = knowledgeBasesByStage(
		[
			baseOf("handbook"),
			baseOf("tickets"),
			baseOf("draft", { ingested: false, chunks: 0 }),
			baseOf("broken", { last_ingestion_error: "API key expired." }),
		],
		catalogOf([indexOf("handbook", "ready"), indexOf("tickets", "building")]),
	);

	expect(groups.ready.map((item) => item.knowledgeBase.id)).toEqual([
		"handbook",
	]);
	expect(groups.in_progress.map((item) => item.knowledgeBase.id)).toEqual([
		"tickets",
		"draft",
	]);
	expect(groups.in_progress.map((item) => item.state)).toEqual([
		"building",
		"not_indexed",
	]);
	expect(groups.attention.map((item) => item.knowledgeBase.id)).toEqual([
		"broken",
	]);
	expect(groups.ready[0].indexes).toHaveLength(1);
});

test("opens on the first stage that has a knowledge base", () => {
	const onlyFailures = knowledgeBasesByStage(
		[baseOf("broken", { last_ingestion_error: "boom" })],
		catalogOf([]),
	);
	expect(openingStage(onlyFailures)).toBe("attention");
	expect(openingStage(knowledgeBasesByStage([], catalogOf([])))).toBe("ready");
});

test("drops an unknown stage from the link instead of failing", () => {
	expect(
		knowledgeBasesSearchSchema.parse({
			stage: "archived",
			defaultIndex: "handbook",
		}),
	).toEqual({ stage: undefined, defaultIndex: "handbook" });
});
