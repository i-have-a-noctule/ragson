import { formatInt } from "@/shared/lib/format";

export const CASES_PER_PAGE = 200;

export interface CasePage<CaseT> {
	cases: CaseT[];
	pageIndex: number;
	pageCount: number;
	firstPosition: number;
}

/** One page of the shown cases; a page past the end shows the last page. */
export function casePage<CaseT>(
	cases: readonly CaseT[],
	requestedPageIndex: number,
): CasePage<CaseT> {
	const pageCount = Math.max(1, Math.ceil(cases.length / CASES_PER_PAGE));
	const pageIndex = Math.min(Math.max(requestedPageIndex, 0), pageCount - 1);
	const start = pageIndex * CASES_PER_PAGE;
	return {
		cases: cases.slice(start, start + CASES_PER_PAGE),
		pageIndex,
		pageCount,
		firstPosition: start + 1,
	};
}

export function describeCasePage(page: CasePage<unknown>, total: number) {
	const lastPosition = page.firstPosition + page.cases.length - 1;
	return `${formatInt(page.firstPosition)} to ${formatInt(lastPosition)} of ${formatInt(total)}`;
}
