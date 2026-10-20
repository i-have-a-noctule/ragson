import { z } from "zod";

import type {
	DatasetCase,
	DatasetFile,
	DatasetFileRead,
} from "./dataset-types";

const SOURCE_PATH_SEPARATOR = /[\n,]/;
const UNREADABLE_FILE_MESSAGE =
	"This file is not a dataset JSON file. Export a dataset to see the expected format.";

const datasetFileSchema = z.object({
	dataset_id: z.string().nullish(),
	name: z.string(),
	description: z.string().default(""),
	knowledge_base_ids: z.array(z.string()).default([]),
	cases: z.array(
		z.object({
			case_id: z.string().nullish(),
			question: z.string(),
			expected_answer: z.string(),
			category: z.string().nullish(),
			expected_source_paths: z.array(z.string()).default([]),
		}),
	),
}) satisfies z.ZodType<DatasetFile, unknown>;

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

export const formatSourcePaths = (paths: string[]) => paths.join("\n");

export const withKnowledgeBaseAssignment = (
	knowledgeBaseIds: string[],
	knowledgeBaseId: string,
	isAssigned: boolean,
) =>
	isAssigned
		? [...knowledgeBaseIds, knowledgeBaseId]
		: knowledgeBaseIds.filter((assignedId) => assignedId !== knowledgeBaseId);

export function parseDatasetFile(fileText: string): DatasetFileRead {
	try {
		const parsed = datasetFileSchema.safeParse(JSON.parse(fileText));
		return parsed.success
			? { ok: true, datasetFile: parsed.data }
			: { ok: false, message: UNREADABLE_FILE_MESSAGE };
	} catch {
		return { ok: false, message: UNREADABLE_FILE_MESSAGE };
	}
}
