import { expect, test } from "vitest";

import { buildTrack, firstStepOfStage, headlineCount } from "./build-track";
import type { IndexInfo, KnowledgeBaseInfo } from "./knowledge-base-types";

const knowledgeBase: KnowledgeBaseInfo = {
	id: "handbook",
	name: "Handbook",
	description: null,
	origin: "uploaded",
	ingested: true,
	documents: 12,
	chunks: 340,
	embedding_model: null,
	last_ingested_at: null,
	last_ingestion_error: null,
	source_files: [],
	text_language: "english",
};

const index = (
	indexId: string,
	status: IndexInfo["status"] = "ready",
): IndexInfo => ({
	knowledge_base_id: "handbook",
	index_id: indexId,
	is_default: indexId === "default",
	status,
	chunks: 340,
});

const statesOf = (knowledge: KnowledgeBaseInfo, indexes: IndexInfo[]) =>
	buildTrack(knowledge, indexes).map((step) => step.state);

test("marks every step done once the default index is ready", () => {
	expect(statesOf(knowledgeBase, [index("default")])).toEqual([
		"done",
		"done",
		"done",
		"done",
		"done",
	]);
});

test("waits on chunking when no index exists yet", () => {
	expect(statesOf(knowledgeBase, [])).toEqual([
		"done",
		"done",
		"done",
		"current",
		"upcoming",
	]);
});

test("shows the index step as current while an index builds", () => {
	expect(statesOf(knowledgeBase, [index("default", "building")])).toEqual([
		"done",
		"done",
		"done",
		"done",
		"current",
	]);
});

test("flags a failed ingestion and a failed index", () => {
	expect(
		statesOf({ ...knowledgeBase, last_ingestion_error: "boom" }, [
			index("default"),
			index("semantic", "failed"),
		]),
	).toEqual(["failed", "done", "done", "done", "failed"]);
});

test("skips organising for an imported bundle", () => {
	expect(
		statesOf({ ...knowledgeBase, origin: "imported" }, [index("default")])[1],
	).toBe("skipped");
});

test("finds the first step that opens a stage", () => {
	const steps = buildTrack(knowledgeBase, []);
	expect(firstStepOfStage(steps, "okf")?.id).toBe("organise");
	expect(firstStepOfStage(steps, "vectors")?.id).toBe("index");
});

test("counts chunks, or documents when nothing is chunked", () => {
	expect(headlineCount(knowledgeBase)).toEqual({
		value: 340,
		unit: "chunks",
	});
	expect(headlineCount({ ...knowledgeBase, chunks: 0 })).toEqual({
		value: 12,
		unit: "documents",
	});
});
