import { expect, test } from "vitest";

import {
	describeKnowledgeBaseChoice,
	orderKnowledgeBaseChoices,
} from "./knowledge-base-choices";
import type { KnowledgeBaseInfo } from "./knowledge-base-types";

const knowledgeBaseOf = (
	id: string,
	changes: Partial<KnowledgeBaseInfo> = {},
): KnowledgeBaseInfo => ({
	id,
	name: null,
	description: null,
	origin: "uploaded",
	ingested: true,
	documents: 3,
	chunks: 12,
	embedding_model: null,
	last_ingested_at: null,
	last_ingestion_error: null,
	created_at: null,
	source_files: [],
	text_language: "english",
	preloaded: false,
	...changes,
});

test("lists the indexed knowledge bases first, newest first, built-in ones last", () => {
	const ordered = orderKnowledgeBaseChoices([
		knowledgeBaseOf("built_in"),
		knowledgeBaseOf("old", { created_at: "2026-01-01T00:00:00Z" }),
		knowledgeBaseOf("no_index", {
			ingested: false,
			created_at: "2026-12-01T00:00:00Z",
		}),
		knowledgeBaseOf("new", { created_at: "2026-11-01T00:00:00Z" }),
	]);
	expect(ordered.map((knowledgeBase) => knowledgeBase.id)).toEqual([
		"new",
		"old",
		"built_in",
		"no_index",
	]);
});

test("describes the documents and the creation date", () => {
	expect(
		describeKnowledgeBaseChoice(
			knowledgeBaseOf("new", {
				documents: 1,
				created_at: "2026-11-01T12:00:00Z",
			}),
		),
	).toBe("1 document · Created Nov 1, 2026");
	expect(
		describeKnowledgeBaseChoice(
			knowledgeBaseOf("built_in", { documents: 1200, origin: "built_in" }),
		),
	).toBe("1,200 documents · Built in");
	expect(describeKnowledgeBaseChoice(knowledgeBaseOf("undated"))).toBe(
		"3 documents",
	);
	expect(
		describeKnowledgeBaseChoice(knowledgeBaseOf("undated"), {
			indexes: 1,
			testsets: 2,
		}),
	).toBe("3 documents · 1 index · 2 test sets");
});
