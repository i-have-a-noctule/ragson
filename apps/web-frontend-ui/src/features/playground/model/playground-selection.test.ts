import { expect, test } from "vitest";

import type {
	IndexCatalog,
	KnowledgeBaseInfo,
} from "@/features/knowledge-bases";
import { toggled } from "@/shared/lib/set-membership";
import { playgroundSearchSchema } from "./playground-search";
import { playgroundChoicesOf } from "./playground-selection";

const knowledgeBase = (id: string, ingested = true): KnowledgeBaseInfo => ({
	id,
	origin: "built_in",
	ingested,
	chunks: 10,
	embedding_model: null,
	last_ingested_at: null,
	last_ingestion_error: null,
});

const readyIndex = (knowledgeBaseId: string, indexId: string) => ({
	knowledge_base_id: knowledgeBaseId,
	index_id: indexId,
	is_default: indexId === "default",
	status: "ready" as const,
	chunks: 5,
});

const catalog: IndexCatalog = {
	knowledgeBaseIds: ["docs", "wiki"],
	indexesByKnowledgeBase: new Map([
		["docs", [readyIndex("docs", "default"), readyIndex("docs", "whole-doc")]],
		["wiki", [readyIndex("wiki", "default")]],
	]),
	loadErrorsByKnowledgeBase: new Map(),
};

test("defaults to every architecture, ingested knowledge base and the default index", () => {
	const choices = playgroundChoicesOf(
		{},
		[
			knowledgeBase("docs"),
			knowledgeBase("wiki"),
			knowledgeBase("drafts", false),
		],
		catalog,
		new Map([["knowledge_graph", "No graph store"]]),
	);
	expect(choices.selectedKnowledgeBaseIds).toEqual(["docs", "wiki"]);
	expect(choices.selectedStrategies.has("knowledge_graph")).toBe(false);
	expect(choices.selectedStrategies.size).toBe(6);
	expect(choices.selectedIndexIds).toEqual(["default"]);
	expect(choices.runCount).toBe(6);
});

test("narrows to the URL's choices", () => {
	const choices = playgroundChoicesOf(
		{
			strategies: ["simple"],
			skippedKnowledgeBases: ["wiki"],
			indexes: ["whole-doc", "missing"],
		},
		[knowledgeBase("docs"), knowledgeBase("wiki")],
		catalog,
		new Map(),
	);
	expect(choices.indexes.map((index) => index.indexId)).toEqual([
		"default",
		"whole-doc",
	]);
	expect(choices.selectedIndexIds).toEqual(["whole-doc"]);
	expect(choices.runCount).toBe(1);
});

test("rejects unknown strategies in the URL", () => {
	expect(
		playgroundSearchSchema.safeParse({ strategies: ["nope"] }).success,
	).toBe(false);
	expect(toggled(["simple"], "agentic", true)).toEqual(["simple", "agentic"]);
	expect(toggled(["simple", "agentic"], "simple", false)).toEqual(["agentic"]);
});
