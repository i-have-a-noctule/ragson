import { expect, test } from "vitest";
import { isSameChoiceSet, withChoiceToggled } from "./evaluator-choices";

const CONCISE = { source: "built_in" as const, evaluator_id: "concise" };
const POLICY = { source: "saved" as const, evaluator_id: "evl_1" };

test("a toggle adds a choice once and removes it", () => {
	const chosen = withChoiceToggled([CONCISE], POLICY, true);

	expect(chosen).toEqual([CONCISE, POLICY]);
	expect(withChoiceToggled(chosen, POLICY, true)).toEqual(chosen);
	expect(withChoiceToggled(chosen, CONCISE, false)).toEqual([POLICY]);
});

test("two sets match in any order", () => {
	expect(isSameChoiceSet([CONCISE, POLICY], [POLICY, CONCISE])).toBe(true);
	expect(isSameChoiceSet([CONCISE], [CONCISE, POLICY])).toBe(false);
});
