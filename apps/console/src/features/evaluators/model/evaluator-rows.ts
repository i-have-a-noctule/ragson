import {
	EVALUATOR_SOURCE_LABELS,
	evaluatorSummaryOf,
	isSavedEvaluator,
} from "./evaluator-form";
import type {
	EvaluatorEntry,
	JudgeCriterion,
	JudgePromptEntry,
} from "./evaluator-types";
import {
	JUDGE_CRITERION_LABELS,
	JUDGE_CRITERION_SUMMARIES,
} from "./judge-criteria";

/** What scores an answer with the decision model: the judge criteria and the evaluators in one list. */
export type EvaluatorRow =
	| {
			kind: "judge";
			id: JudgeCriterion;
			name: string;
			entry: JudgePromptEntry;
	  }
	| { kind: "evaluator"; id: string; name: string; entry: EvaluatorEntry };

export const evaluatorRowsOf = (
	judgePrompts: readonly JudgePromptEntry[],
	evaluators: readonly EvaluatorEntry[],
): EvaluatorRow[] => [
	...judgePrompts.map(
		(entry): EvaluatorRow => ({
			kind: "judge",
			id: entry.criterion,
			name: JUDGE_CRITERION_LABELS[entry.criterion],
			entry,
		}),
	),
	...evaluators.map(
		(entry): EvaluatorRow => ({
			kind: "evaluator",
			id: entry.evaluator_id,
			name: entry.name,
			entry,
		}),
	),
];

export const rowTypeOf = (row: EvaluatorRow): string =>
	row.kind === "judge" ? "Judge" : EVALUATOR_SOURCE_LABELS[row.entry.source];

export const rowSummaryOf = (row: EvaluatorRow): string =>
	row.kind === "judge"
		? JUDGE_CRITERION_SUMMARIES[row.id]
		: evaluatorSummaryOf(row.entry);

export const isEditedJudgeRow = (row: EvaluatorRow): boolean =>
	row.kind === "judge" && row.entry.is_edited;

export const isSavedRow = (row: EvaluatorRow): boolean =>
	row.kind === "evaluator" && isSavedEvaluator(row.entry);
