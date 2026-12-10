import type { EvaluationCaseResult } from "./experiment-types";

export interface FailedRun {
	key: string;
	contenderId: string;
	question: string;
	error: string;
}

const UNKNOWN_ERROR = "The run recorded no error message.";

/** Every run that failed, with its question and error, in testset order. */
export const failedRunsOf = (
	cases: readonly EvaluationCaseResult[],
): FailedRun[] =>
	cases.flatMap((caseResult) =>
		caseResult.runs
			.filter((run) => run.status === "failed")
			.map((run) => ({
				key: `${caseResult.case.case_id}|${run.contender_id}`,
				contenderId: run.contender_id,
				question: caseResult.case.question,
				error: run.error?.trim() || UNKNOWN_ERROR,
			})),
	);
