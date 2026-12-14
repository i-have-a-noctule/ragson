import { expect, test } from "vitest";
import {
	evaluatorRowsOf,
	isEditedJudgeRow,
	isSavedRow,
	rowTypeOf,
} from "./evaluator-rows";
import type { EvaluatorEntry, JudgePromptEntry } from "./evaluator-types";

const PROMPT = {
	criterion: "correctness_probability" as const,
	instructions: "Is it right?",
	pass_criterion: "Right.",
	fail_criterion: "Wrong.",
};
const EDITED: JudgePromptEntry = {
	...PROMPT,
	default: PROMPT,
	is_edited: true,
	updated_at: "2026-12-12T00:00:00Z",
};
const SAVED: EvaluatorEntry = {
	evaluator_id: "evl_1",
	source: "saved",
	name: "Polite tone",
	description: "",
	instruction: "{{answer}}",
	pass_criterion: "Polite.",
	fail_criterion: "Rude.",
	version: "1",
	updated_at: null,
};

test("the judge criteria come first, and only a saved evaluator can be deleted", () => {
	const rows = evaluatorRowsOf(
		[EDITED],
		[SAVED, { ...SAVED, evaluator_id: "concise", source: "built_in" }],
	);

	expect(rows.map((row) => [row.name, rowTypeOf(row)])).toEqual([
		["Correct", "Judge"],
		["Polite tone", "Saved"],
		["Polite tone", "Built in"],
	]);
	expect(rows.map(isSavedRow)).toEqual([false, true, false]);
	expect(rows.map(isEditedJudgeRow)).toEqual([true, false, false]);
});
