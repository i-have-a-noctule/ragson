export interface PickerOption {
	value: string;
	label: string;
}

/** The fields of an experiment the picker reads; a whole experiment fits them. */
interface PickedRun {
	contender_id: string;
	result?: unknown;
}

interface PickedCase {
	case: { case_id: string; question: string };
	runs: readonly PickedRun[];
}

/** Each contender by the name the server gives it in the experiment summary, in the same order. */
export const contenderOptionsOf = (
	contenders: readonly { contender_id: string }[],
	contenderNames: readonly string[],
): PickerOption[] =>
	contenders.map((contender, position) => ({
		value: contender.contender_id,
		label: contenderNames[position] ?? contender.contender_id,
	}));

/** The questions the contender answered: a run with no stored answer can not be tried. */
export const answeredQuestionOptionsOf = (
	cases: readonly PickedCase[],
	contenderId: string,
): PickerOption[] =>
	cases
		.filter((caseResult) =>
			caseResult.runs.some(
				(run) => run.contender_id === contenderId && run.result != null,
			),
		)
		.map((caseResult) => ({
			value: caseResult.case.case_id,
			label: caseResult.case.question,
		}));
