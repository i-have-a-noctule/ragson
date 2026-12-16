import { expect, test } from "vitest";
import { streamBoundaries, windowsCovering } from "./chunker-scenes";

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
