import { z } from "zod";

export const NEW_DATASET_METHODS = ["generate", "import", "empty"] as const;

export type NewDatasetMethod = (typeof NEW_DATASET_METHODS)[number];

export const DEFAULT_NEW_DATASET_METHOD: NewDatasetMethod = "generate";

export const newDatasetSearchSchema = z.object({
	knowledgeBaseId: z.string().optional().catch(undefined),
	method: z.enum(NEW_DATASET_METHODS).optional().catch(undefined),
});

export type NewDatasetSearch = z.infer<typeof newDatasetSearchSchema>;

export const DATASET_NAME_MAXIMUM_LENGTH = 120;
export const DATASET_DESCRIPTION_MAXIMUM_LENGTH = 2000;

interface NewDatasetChoice {
	method: NewDatasetMethod;
	knowledgeBaseId: string | null;
	hasFile: boolean;
	fileErrorCount: number;
	name: string;
}

export function newDatasetProblem({
	method,
	knowledgeBaseId,
	hasFile,
	fileErrorCount,
	name,
}: NewDatasetChoice): string | null {
	if (!knowledgeBaseId)
		return "Pick the knowledge base these questions are about.";
	if (method === "import" && !hasFile)
		return "Choose a CSV or JSON file first.";
	if (method === "import" && fileErrorCount > 0)
		return "Fix the problems listed under the file, then choose it again.";
	if (method === "empty" && !name.trim()) return "Name the dataset first.";
	return null;
}
