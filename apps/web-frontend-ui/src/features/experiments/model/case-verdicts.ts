import { formatPercent } from "@/shared/lib/format";
import type { CaseVerdictRow, StrategyRun } from "./experiment-types";

const CORRECTNESS_THRESHOLD = 0.5;

export const categoryOf = (row: CaseVerdictRow) => row.category ?? null;

export function orderByCategory(rows: CaseVerdictRow[]): CaseVerdictRow[] {
	return [...rows].sort((first, second) => {
		const firstCategory = categoryOf(first);
		const secondCategory = categoryOf(second);
		if (firstCategory === secondCategory) return 0;
		if (firstCategory === null) return 1;
		if (secondCategory === null) return -1;
		return firstCategory.localeCompare(secondCategory);
	});
}

export const startsCategory = (rows: CaseVerdictRow[], rowIndex: number) =>
	rowIndex === 0 ||
	categoryOf(rows[rowIndex - 1]) !== categoryOf(rows[rowIndex]);

export type CaseVerdict =
	| { kind: "unscored" }
	| { kind: "scored"; passed: boolean; label: string };

export function caseVerdictOf(run: StrategyRun | undefined): CaseVerdict {
	const evaluation = run?.evaluation ?? null;
	if (!evaluation) return { kind: "unscored" };
	const correctness =
		evaluation.reference_metrics?.correctness_probability ?? null;
	const correctnessText =
		correctness === null
			? ""
			: ` · ${correctness >= CORRECTNESS_THRESHOLD ? "correct" : "incorrect"} (${formatPercent(correctness)})`;
	return {
		kind: "scored",
		passed: evaluation.passed,
		label: `${evaluation.passed ? "Passed" : "Failed"}${correctnessText}`,
	};
}
