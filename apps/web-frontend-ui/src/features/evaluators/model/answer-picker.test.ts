import { expect, test } from "vitest";
import { answeredQuestionOptionsOf, contenderOptionsOf } from "./answer-picker";

const caseResult = (caseId: string, answeredBy: string[]) => ({
	case: { case_id: caseId, question: `Question ${caseId}` },
	runs: ["a", "b"].map((contenderId) => ({
		contender_id: contenderId,
		result: answeredBy.includes(contenderId) ? { answer: "x" } : null,
	})),
});

const CASES = [caseResult("1", ["a", "b"]), caseResult("2", ["b"])];

test("contenders take the names of the experiment summary", () => {
	expect(
		contenderOptionsOf(
			[{ contender_id: "a" }, { contender_id: "b" }],
			["Baseline"],
		),
	).toEqual([
		{ value: "a", label: "Baseline" },
		{ value: "b", label: "b" },
	]);
});

test("only the questions the contender answered can be tried", () => {
	expect(answeredQuestionOptionsOf(CASES, "a")).toEqual([
		{ value: "1", label: "Question 1" },
	]);
	expect(answeredQuestionOptionsOf(CASES, "b")).toHaveLength(2);
});
