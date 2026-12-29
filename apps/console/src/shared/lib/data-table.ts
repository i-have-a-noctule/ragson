export type SortDirection = "ascending" | "descending";

export interface TableSort {
	columnId: string;
	direction: SortDirection;
}

export type SortValue = string | number | null;

export type SelectionState = "none" | "some" | "all";

const compareValues = (left: SortValue, right: SortValue) =>
	typeof left === "number" && typeof right === "number"
		? left - right
		: String(left).localeCompare(String(right), undefined, {
				numeric: true,
				sensitivity: "base",
			});

/** Sorts a copy of the rows. Rows with no value go last in both directions, and equal rows keep their order. */
export function sortRows<Row>(
	rows: readonly Row[],
	sortValue: (row: Row) => SortValue,
	direction: SortDirection,
): Row[] {
	const sign = direction === "ascending" ? 1 : -1;
	return rows
		.map((row, position) => ({ row, position, value: sortValue(row) }))
		.sort((left, right) => {
			if (left.value === null || right.value === null) {
				if (left.value === right.value) return left.position - right.position;
				return left.value === null ? 1 : -1;
			}
			return (
				sign * compareValues(left.value, right.value) ||
				left.position - right.position
			);
		})
		.map(({ row }) => row);
}

/** A click on the sorted column turns its direction; a click on another column starts at that column's own direction. */
export function nextSort(
	current: TableSort | null,
	columnId: string,
	firstDirection: SortDirection,
): TableSort {
	if (current?.columnId !== columnId)
		return { columnId, direction: firstDirection };
	return {
		columnId,
		direction: current.direction === "ascending" ? "descending" : "ascending",
	};
}

export function selectionState(
	selectedKeys: readonly string[],
	selectableKeys: readonly string[],
): SelectionState {
	const selectedCount = selectableKeys.filter((key) =>
		selectedKeys.includes(key),
	).length;
	if (selectedCount === 0) return "none";
	return selectedCount === selectableKeys.length ? "all" : "some";
}

/** The keys from the anchor to the target, in the order shown, for a Shift-click range. */
export function keysBetween(
	orderedKeys: readonly string[],
	anchorKey: string,
	targetKey: string,
): string[] {
	const anchor = orderedKeys.indexOf(anchorKey);
	const target = orderedKeys.indexOf(targetKey);
	if (anchor === -1 || target === -1) return [targetKey];
	return orderedKeys.slice(
		Math.min(anchor, target),
		Math.max(anchor, target) + 1,
	);
}

/** The selection after some keys are checked or cleared together. */
export function withKeys(
	selectedKeys: readonly string[],
	keys: readonly string[],
	isSelected: boolean,
): string[] {
	const next = new Set(selectedKeys);
	for (const key of keys) {
		if (isSelected) next.add(key);
		else next.delete(key);
	}
	return [...next];
}

/** The last group whose heading reached the line; the first one until then. A pixel of slack absorbs rounding. */
export const groupAtTop = (tops: readonly number[], line: number): number =>
	Math.max(0, tops.filter((top) => top <= line + 1).length - 1);
