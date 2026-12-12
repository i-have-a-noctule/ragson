import type { TestsetCase } from "./testset-types";

const SOURCE_PATH_SEPARATOR = /[\n,]/;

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

export const parseSourcePaths = (typedPaths: string) =>
	typedPaths
		.split(SOURCE_PATH_SEPARATOR)
		.map((path) => path.trim())
		.filter(Boolean);

export const formatSourcePaths = (paths: readonly string[]) => paths.join(", ");
