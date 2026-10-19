export const FIRST_PAGE = 1;
const PAGES_AROUND_CURRENT = 2;
// First page, gap, the current page with its neighbours, gap, last page.
const VISIBLE_SLOTS = 2 * PAGES_AROUND_CURRENT + 5;
const PAGES_BESIDE_SINGLE_GAP = VISIBLE_SLOTS - 2;

function pageRange(firstPage: number, lastPage: number): number[] {
	return Array.from({ length: lastPage - firstPage + 1 }, (_, offset) => firstPage + offset);
}

/** Always returns the same number of slots (null is a gap), so the controls keep one width while paging. */
export function visiblePageNumbers(page: number, pageCount: number): (number | null)[] {
	if (pageCount <= VISIBLE_SLOTS) return pageRange(FIRST_PAGE, pageCount);
	if (page <= FIRST_PAGE + PAGES_AROUND_CURRENT + 2) {
		return [...pageRange(FIRST_PAGE, PAGES_BESIDE_SINGLE_GAP), null, pageCount];
	}
	if (page >= pageCount - PAGES_AROUND_CURRENT - 2) {
		return [FIRST_PAGE, null, ...pageRange(pageCount - PAGES_BESIDE_SINGLE_GAP + 1, pageCount)];
	}
	return [FIRST_PAGE, null, ...pageRange(page - PAGES_AROUND_CURRENT, page + PAGES_AROUND_CURRENT), null, pageCount];
}
