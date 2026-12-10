import { expect, test } from "vitest";

import { answerBlocks, inlineSegments } from "./answer-markdown";

test("splits bold text and source citations out of a line", () => {
	expect(
		inlineSegments("**Leave** is 16 weeks [parental/leave-policy.md]."),
	).toEqual([
		{ kind: "bold", text: "Leave" },
		{ kind: "text", text: " is 16 weeks " },
		{ kind: "citation", text: "parental/leave-policy.md" },
		{ kind: "text", text: "." },
	]);
});

test("keeps brackets that are not a file citation as text", () => {
	expect(inlineSegments("see [note] here")).toEqual([
		{ kind: "text", text: "see [note] here" },
	]);
});

test("groups paragraphs and lists", () => {
	expect(
		answerBlocks("Intro line\nstill intro\n\n- one\n- **two**\n1. first\nEnd"),
	).toEqual([
		{
			kind: "paragraph",
			segments: [{ kind: "text", text: "Intro line still intro" }],
		},
		{
			kind: "list",
			ordered: false,
			items: [[{ kind: "text", text: "one" }], [{ kind: "bold", text: "two" }]],
		},
		{ kind: "list", ordered: true, items: [[{ kind: "text", text: "first" }]] },
		{ kind: "paragraph", segments: [{ kind: "text", text: "End" }] },
	]);
});
