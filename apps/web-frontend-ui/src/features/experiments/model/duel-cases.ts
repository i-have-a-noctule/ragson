import type {
	CaseOutcome,
	DuelReport,
	EvaluationCaseResult,
	StrategyRun,
} from "./experiment-types";

/** One case of a duel with the two runs it compared. */
export interface DuelCase extends CaseOutcome {
	first: StrategyRun;
	second: StrategyRun;
}

export interface DuelCaseGroups {
	firstWins: DuelCase[];
	secondWins: DuelCase[];
	even: DuelCase[];
	notJudged: DuelCase[];
}

const runOf = (caseResult: EvaluationCaseResult, contenderId: string) =>
	caseResult.runs.find((run) => run.contender_id === contenderId);

/** The duel cases joined to their runs and grouped by outcome; a case missing from the experiment is left out. */
export function duelCaseGroups(
	report: DuelReport,
	cases: readonly EvaluationCaseResult[],
): DuelCaseGroups {
	const caseById = new Map(
		cases.map((caseResult) => [caseResult.case.case_id, caseResult]),
	);
	const joined = report.cases.flatMap((outcome) => {
		const caseResult = caseById.get(outcome.case_id);
		const first = caseResult && runOf(caseResult, report.first_contender_id);
		const second = caseResult && runOf(caseResult, report.second_contender_id);
		return first && second ? [{ ...outcome, first, second }] : [];
	});
	const withWinner = (winner: CaseOutcome["winner"]) =>
		joined.filter((duelCase) => duelCase.winner === winner);
	return {
		firstWins: withWinner("first"),
		secondWins: withWinner("second"),
		even: withWinner("even"),
		notJudged: withWinner("not_judged"),
	};
}
