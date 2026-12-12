import { caseDraftFrom, NO_CATEGORY } from "./case-grid";
import type { TestsetCaseDraft } from "./testset-types";

/** One case typed in the New testset drawer, before the testset exists. */
export interface CaseDraftRow {
	key: string;
	question: string;
	expectedAnswer: string;
	category: string;
	sourcePaths: string;
}

export type CaseDraftField = "question" | "expectedAnswer";

export interface CaseDraftProblem {
	key: string;
	field: CaseDraftField;
	message: string;
}

export const emptyCaseDraftRow = (key: string): CaseDraftRow => ({
	key,
	question: "",
	expectedAnswer: "",
	category: NO_CATEGORY,
	sourcePaths: "",
});

export const isBlankCaseDraftRow = (row: CaseDraftRow) =>
	!row.question.trim() &&
	!row.expectedAnswer.trim() &&
	!row.sourcePaths.trim() &&
	row.category === NO_CATEGORY;

/** The cases to send, skipping blank rows, and what a half-filled row still needs. */
export function readCaseDraftRows(rows: CaseDraftRow[]): {
	cases: TestsetCaseDraft[];
	problems: CaseDraftProblem[];
} {
	const cases: TestsetCaseDraft[] = [];
	const problems: CaseDraftProblem[] = [];
	rows.forEach((row, position) => {
		if (isBlankCaseDraftRow(row)) return;
		const draft = caseDraftFrom(row);
		if (draft) {
			cases.push(draft);
			return;
		}
		const caseNumber = position + 1;
		if (!row.question.trim())
			problems.push({
				key: row.key,
				field: "question",
				message: `Case ${caseNumber} needs its question.`,
			});
		if (!row.expectedAnswer.trim())
			problems.push({
				key: row.key,
				field: "expectedAnswer",
				message: `Case ${caseNumber} needs its expected answer.`,
			});
	});
	return { cases, problems };
}
