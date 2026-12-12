import { expect, test } from "vitest";

import type { StrategyRun } from "./experiment-types";
import { failedRunsOf } from "./failed-runs";

const run = (contenderId: string, error: string | null): StrategyRun => ({
	contender_id: contenderId,
	strategy: "simple",
	index_id: "default",
	status: error === null ? "done" : "failed",
	error,
});

const caseResult = (caseId: string, runs: StrategyRun[]) => ({
	case: {
		case_id: caseId,
		question: `question ${caseId}`,
		expected_answer: "",
		expected_source_paths: [],
	},
	runs,
});

test("lists every failed run with its question and error", () => {
	expect(
		failedRunsOf([
			caseResult("1", [run("a", null), run("b", "Rate limited")]),
			caseResult("2", [run("a", " ")]),
		]),
	).toEqual([
		{
			key: "1|b",
			contenderId: "b",
			question: "question 1",
			error: "Rate limited",
		},
		{
			key: "2|a",
			contenderId: "a",
			question: "question 2",
			error: "The run recorded no error message.",
		},
	]);
});
