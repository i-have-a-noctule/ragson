import { formatSourcePaths, parseSourcePaths } from "./testset-cases";
import type {
	TestsetCase,
	TestsetCaseDraft,
	TestsetCasePatch,
} from "./testset-types";
import { QUERY_TYPES } from "./query-types";

export type CaseTextField =
	| "question"
	| "expected_answer"
	| "expected_source_paths";

export type CellEdit =
	| { kind: "unchanged" }
	| { kind: "invalid"; message: string }
	| { kind: "patch"; patch: TestsetCasePatch };

export type SelectionState = "none" | "some" | "all";

// Radix forbids "" as a Select item value, so clearing the category has its own sentinel.
export const NO_CATEGORY = "no-category";

const REQUIRED_FIELD_MESSAGES = {
	question: "A case needs its question.",
	expected_answer: "A case needs its expected answer.",
} as const;

export const cellText = (testsetCase: TestsetCase, field: CaseTextField) =>
	field === "expected_source_paths"
		? formatSourcePaths(testsetCase.expected_source_paths)
		: testsetCase[field];

export function cellEdit(
	testsetCase: TestsetCase,
	field: CaseTextField,
	typedText: string,
): CellEdit {
	if (field === "expected_source_paths") {
		const paths = parseSourcePaths(typedText);
		const isSame =
			formatSourcePaths(paths) ===
			formatSourcePaths(testsetCase.expected_source_paths);
		return isSame
			? { kind: "unchanged" }
			: { kind: "patch", patch: { expected_source_paths: paths } };
	}
	const text = typedText.trim();
	if (text === testsetCase[field]) return { kind: "unchanged" };
	if (!text)
		return { kind: "invalid", message: REQUIRED_FIELD_MESSAGES[field] };
	return { kind: "patch", patch: { [field]: text } };
}

export const categoryPatch = (value: string): TestsetCasePatch => ({
	category: value === NO_CATEGORY ? null : value,
});

// The known query types, plus a case's own category when it is not one of them (seed and
// imported files may carry any category), so the select can still show it.
export function categoryChoices(category: string | null | undefined) {
	const queryTypes = Object.keys(QUERY_TYPES);
	return category && !queryTypes.includes(category)
		? [...queryTypes, category]
		: queryTypes;
}

export function selectionState(
	selectedIds: readonly string[],
	shownIds: readonly string[],
): SelectionState {
	const selectedCount = shownIds.filter((caseId) =>
		selectedIds.includes(caseId),
	).length;
	if (selectedCount === 0) return "none";
	return selectedCount === shownIds.length ? "all" : "some";
}

interface TypedCase {
	question: string;
	expectedAnswer: string;
	category: string;
	sourcePaths: string;
}

export function caseDraftFrom({
	question,
	expectedAnswer,
	category,
	sourcePaths,
}: TypedCase): TestsetCaseDraft | null {
	if (!question.trim() || !expectedAnswer.trim()) return null;
	return {
		question: question.trim(),
		expected_answer: expectedAnswer.trim(),
		category: category === NO_CATEGORY ? null : category,
		expected_source_paths: parseSourcePaths(sourcePaths),
	};
}
