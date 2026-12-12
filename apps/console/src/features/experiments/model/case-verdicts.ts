import type { CaseVerdictRow } from "./experiment-types";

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
