import { expect, it } from "vitest";
import { loopProblems } from "@/shared/ui/explainer/loop-contract";
import {
	chunkingLoopOf,
	INDEX_LOOPS,
	LOOPED_CHUNKING_PARAMETERS,
} from "./index-loops";

it("draws a short readable loop for every option of an index", async () => {
	const chunkingLoops = LOOPED_CHUNKING_PARAMETERS.flatMap(
		(name) => chunkingLoopOf({ name, title: name }) ?? [],
	);
	const problems = await Promise.all(
		[...Object.values(INDEX_LOOPS), ...chunkingLoops].map(loopProblems),
	);
	expect(chunkingLoops).toHaveLength(LOOPED_CHUNKING_PARAMETERS.length);
	expect(problems.flat()).toEqual([]);
});
