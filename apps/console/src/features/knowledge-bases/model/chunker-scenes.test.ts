import { expect, test } from "vitest";
import { streamBoundaries, windowsCovering } from "./chunker-scenes";
import { describePreviewWork } from "./chunking-preview";

test("splits a stream at every window edge", () => {
	const scene = {
		layout: "stream" as const,
		text: "abcdefghij",
		windows: [
			{ start: 0, end: 6 },
			{ start: 4, end: 10 },
		],
		steps: [],
	};
	expect(streamBoundaries(scene)).toEqual([0, 4, 6, 10]);
	expect(windowsCovering(4, 6, scene.windows)).toEqual([0, 1]);
	expect(windowsCovering(0, 4, scene.windows)).toEqual([0]);
});

test("says what the preview is waiting for", () => {
	expect(
		describePreviewWork({
			chunker: "semantic",
			include_breadcrumb: false,
			tabular_strategy: "table_profiles",
			chunk_context: "none",
			breakpoint_percentile: 95,
			sentence_buffer_size: 1,
			max_chunk_characters: 2000,
		}),
	).toMatch(/Embedding/);
	expect(
		describePreviewWork({
			chunker: "whole_doc",
			include_breadcrumb: false,
			tabular_strategy: "table_profiles",
			chunk_context: "none",
		}),
	).toBe("Chunking the knowledge base.");
});
