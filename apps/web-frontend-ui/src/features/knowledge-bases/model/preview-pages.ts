export const FIRST_PAGE = 1;
const PAGES_AROUND_CURRENT = 2;
const FIRST_AND_LAST_PAGE_SLOTS = 2;
const GAP_SLOTS = 2;
const CURRENT_PAGE_SLOT = 1;
const VISIBLE_SLOTS =
	FIRST_AND_LAST_PAGE_SLOTS +
	GAP_SLOTS +
	CURRENT_PAGE_SLOT +
	2 * PAGES_AROUND_CURRENT;
const PAGES_BESIDE_SINGLE_GAP = VISIBLE_SLOTS - 2;

function pageRange(firstPage: number, lastPage: number): number[] {
	return Array.from(
		{ length: lastPage - firstPage + 1 },
		(_, offset) => firstPage + offset,
	);
}

// Always the same number of slots (null is a gap), so the page controls keep one width.
export function visiblePageNumbers(
	page: number,
	pageCount: number,
): (number | null)[] {
	if (pageCount <= VISIBLE_SLOTS) return pageRange(FIRST_PAGE, pageCount);
	if (page <= FIRST_PAGE + PAGES_AROUND_CURRENT + 2) {
		return [...pageRange(FIRST_PAGE, PAGES_BESIDE_SINGLE_GAP), null, pageCount];
	}
	if (page >= pageCount - PAGES_AROUND_CURRENT - 2) {
		return [
			FIRST_PAGE,
			null,
			...pageRange(pageCount - PAGES_BESIDE_SINGLE_GAP + 1, pageCount),
		];
	}
	return [
		FIRST_PAGE,
		null,
		...pageRange(page - PAGES_AROUND_CURRENT, page + PAGES_AROUND_CURRENT),
		null,
		pageCount,
	];
}

export type PageSlot =
	| { key: string; kind: "page"; pageNumber: number }
	| { key: string; kind: "gap" };

export const pageSlots = (page: number, pageCount: number): PageSlot[] =>
	visiblePageNumbers(page, pageCount).map((pageNumber, slot, slots) =>
		pageNumber === null
			? { key: `gap-before-${slots[slot + 1]}`, kind: "gap" }
			: { key: `page-${pageNumber}`, kind: "page", pageNumber },
	);
