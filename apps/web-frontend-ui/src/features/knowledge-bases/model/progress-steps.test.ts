import { expect, test } from "vitest";

import {
	indexBuildPercent,
	knowledgeBaseProgressCaption,
} from "./progress-steps";

test("labels bundle and index steps with their counts", () => {
	expect(
		knowledgeBaseProgressCaption({ step: "cataloguing", done: 2, total: 5 }),
	).toBe("Cataloguing files · 2 / 5");
	expect(
		knowledgeBaseProgressCaption({ step: "linking", done: 1, total: 1 }),
	).toBe("Linking concepts");
	expect(
		knowledgeBaseProgressCaption({ step: "converting", done: 0, total: 3 }),
	).toBe("Converting documents · 0 / 3");
});

test("index build progress keeps advancing from the parses and tables to linking", () => {
	expect(indexBuildPercent(undefined)).toBeNull();
	expect(indexBuildPercent({ step: "converting", done: 0, total: 1 })).toBe(0);
	expect(
		indexBuildPercent({ step: "profiling_tables", done: 1, total: 1 }),
	).toBe(40);
	expect(indexBuildPercent({ step: "chunking", done: 0, total: 10 })).toBe(40);
	expect(indexBuildPercent({ step: "embedding", done: 5, total: 10 })).toBe(70);
	expect(indexBuildPercent({ step: "linking", done: 0, total: 0 })).toBe(100);
});
