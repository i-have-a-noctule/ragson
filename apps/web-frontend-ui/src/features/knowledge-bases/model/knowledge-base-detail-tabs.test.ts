import { expect, test } from "vitest";

import {
	indexBuildSearchSchema,
	knowledgeBaseDetailsSearchSchema,
	tabOfStage,
} from "./knowledge-base-detail-tabs";

test("sends a document problem to Files and an index problem to Indexes", () => {
	expect(tabOfStage("sources")).toBe("files");
	expect(tabOfStage("okf")).toBe("files");
	expect(tabOfStage("chunks")).toBe("indexes");
	expect(tabOfStage("vectors")).toBe("indexes");
});

test("keeps a known tab and the list stage, and drops unknown values", () => {
	expect(
		knowledgeBaseDetailsSearchSchema.parse({ stage: "ready", tab: "indexes" }),
	).toEqual({ stage: "ready", tab: "indexes" });
	expect(
		knowledgeBaseDetailsSearchSchema.parse({ stage: "lost", tab: "chunks" }),
	).toEqual({});
});

test("remembers only the details screen as the origin of the index builder", () => {
	expect(
		indexBuildSearchSchema.parse({ knowledgeBaseId: "faq", from: "details" }),
	).toEqual({ knowledgeBaseId: "faq", from: "details" });
	expect(
		indexBuildSearchSchema.parse({ knowledgeBaseId: "faq", from: "elsewhere" }),
	).toEqual({ knowledgeBaseId: "faq" });
});
