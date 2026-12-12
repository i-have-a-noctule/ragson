import { expect, test } from "vitest";
import { duelCaseGroups } from "./duel-cases";
import type {
	CaseOutcome,
	DuelReport,
	EvaluationCaseResult,
	StrategyRun,
} from "./experiment-types";

const run = (contenderId: string): StrategyRun => ({
	contender_id: contenderId,
	strategy: "simple",
	index_id: "default",
	status: "done",
	result: null,
	error: null,
	evaluation: null,
	evaluation_error: null,
});

const caseResult = (caseId: string): EvaluationCaseResult => ({
	case: {
		case_id: caseId,
		question: caseId,
		expected_answer: "",
		expected_source_paths: [],
	},
	category: null,
	runs: [run("a"), run("b")],
});

const outcome = (
	caseId: string,
	winner: CaseOutcome["winner"],
): CaseOutcome => ({
	case_id: caseId,
	question: caseId,
	first_quality: 0.9,
	second_quality: 0.1,
	winner,
	reason: "answer",
});

const report: DuelReport = {
	first_contender_id: "b",
	second_contender_id: "a",
	tie_break: "latency",
	shared: 2,
	win_rate: 0.5,
	cases: [
		outcome("1", "first"),
		outcome("2", "second"),
		outcome("gone", "even"),
	],
};

test("each duel case gets the runs of its two contenders, grouped by outcome", () => {
	const groups = duelCaseGroups(report, [caseResult("1"), caseResult("2")]);

	expect(
		groups.firstWins.map((duelCase) => duelCase.first.contender_id),
	).toEqual(["b"]);
	expect(groups.secondWins.map((duelCase) => duelCase.case_id)).toEqual(["2"]);
	expect(groups.even).toEqual([]);
	expect(groups.notJudged).toEqual([]);
});
