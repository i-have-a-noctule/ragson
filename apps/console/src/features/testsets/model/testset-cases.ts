import type { TestsetCase } from "./testset-types";

const SOURCE_PATH_SEPARATOR = /[\n,]/;
const TYPED_PAGE = /^page\s+([1-9]\d*)$/i;

export const categoriesOf = (cases: TestsetCase[]) =>
	[
		...new Set(
			cases
				.map((testsetCase) => testsetCase.category)
				.filter((category): category is string => typeof category === "string"),
		),
	].sort();

export const casesInCategory = (
	cases: TestsetCase[],
	category: string | null,
) =>
	category === null
		? cases
		: cases.filter((testsetCase) => testsetCase.category === category);

type CaseSources = Required<
	Pick<TestsetCase, "expected_source_paths" | "source_page">
>;

/** Reads "policies/leave.pdf.md, page 4": the paths, then the page of the first one. */
export function parseSources(typedSources: string): CaseSources {
	const parts = typedSources
		.split(SOURCE_PATH_SEPARATOR)
		.map((part) => part.trim())
		.filter(Boolean);
	const page = parts.at(-1)?.match(TYPED_PAGE)?.[1];
	return page
		? { expected_source_paths: parts.slice(0, -1), source_page: Number(page) }
		: { expected_source_paths: parts, source_page: null };
}

export const formatSources = ({
	expected_source_paths,
	source_page,
}: Pick<TestsetCase, "expected_source_paths" | "source_page">) =>
	[
		...expected_source_paths,
		...(source_page ? [`page ${source_page}`] : []),
	].join(", ");
