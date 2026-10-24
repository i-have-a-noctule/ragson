import type { DatasetCase } from "./dataset-types";

const SOURCE_PATH_SEPARATOR = /[\n,]/;

export const categoriesOf = (cases: DatasetCase[]) =>
	[
		...new Set(
			cases
				.map((datasetCase) => datasetCase.category)
				.filter((category): category is string => typeof category === "string"),
		),
	].sort();

export const casesInCategory = (
	cases: DatasetCase[],
	category: string | null,
) =>
	category === null
		? cases
		: cases.filter((datasetCase) => datasetCase.category === category);

export const parseSourcePaths = (typedPaths: string) =>
	typedPaths
		.split(SOURCE_PATH_SEPARATOR)
		.map((path) => path.trim())
		.filter(Boolean);

export const formatSourcePaths = (paths: readonly string[]) => paths.join(", ");
