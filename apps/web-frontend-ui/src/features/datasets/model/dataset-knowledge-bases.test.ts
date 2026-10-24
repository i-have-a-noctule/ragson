import { expect, test } from "vitest";

import { primaryKnowledgeBaseId } from "./dataset-knowledge-bases";

test("the first knowledge base is the primary one", () => {
	expect(primaryKnowledgeBaseId(["a", "b"])).toBe("a");
	expect(primaryKnowledgeBaseId([])).toBeNull();
});
