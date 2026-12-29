import { expect, it } from "vitest";
import { loopProblems } from "@/shared/ui/explainer/loop-contract";
import { LOOPED_PARAMETER_NAMES, parameterLoopOf } from "./parameter-loops";

it("draws a short readable loop for every parameter that has one", async () => {
	const problems = await Promise.all(
		LOOPED_PARAMETER_NAMES.map((name) => {
			const loop = parameterLoopOf({ name, title: name });
			return loop ? loopProblems(loop) : [`${name}: no loop`];
		}),
	);
	expect(problems.flat()).toEqual([]);
});

it("names the loop as the catalog names the parameter", () => {
	expect(
		parameterLoopOf({ name: "top_k", title: "Passages per answer" })?.name,
	).toBe("Passages per answer");
	expect(
		parameterLoopOf({ name: "max_query_rows", title: "Rows per table query" }),
	).toBeUndefined();
});
