import { z } from "zod";
import { codingAgentPrompt } from "@/features/mcp";

export const NEW_TESTSET_METHODS = [
	"coding_agent",
	"generate",
	"import",
	"empty",
] as const;

export type NewTestsetMethod = (typeof NEW_TESTSET_METHODS)[number];

export const DEFAULT_NEW_TESTSET_METHOD: NewTestsetMethod = "coding_agent";

export const newTestsetSearchSchema = z.object({
	knowledgeBaseId: z.string().optional().catch(undefined),
	method: z.enum(NEW_TESTSET_METHODS).optional().catch(undefined),
});

export type NewTestsetSearch = z.infer<typeof newTestsetSearchSchema>;

export const TESTSET_NAME_MAXIMUM_LENGTH = 120;
export const TESTSET_DESCRIPTION_MAXIMUM_LENGTH = 2000;

interface NewTestsetChoice {
	method: NewTestsetMethod;
	knowledgeBaseId: string | null;
	hasFile: boolean;
	fileErrorCount: number;
	name: string;
}

export function newTestsetProblem({
	method,
	knowledgeBaseId,
	hasFile,
	fileErrorCount,
	name,
}: NewTestsetChoice): string | null {
	if (method === "coding_agent") return null;
	if (!knowledgeBaseId)
		return "Pick the knowledge base these questions are about.";
	if (method === "import" && !hasFile)
		return "Choose a CSV or JSON file first.";
	if (method === "import" && fileErrorCount > 0)
		return "Fix the problems listed under the file, then choose it again.";
	if (method === "empty" && !name.trim()) return "Name the test set first.";
	return null;
}

const TESTSET_OPEN_DECISIONS = [
	"How many cases",
	"Which kinds of question (lookups, multi-hop, numbers, questions the documents do not answer)",
	"The test set name",
];

/** The prompt of the coding agent choice: the chosen knowledge base is a fact, the rest is asked. */
export const testsetAgentPrompt = (knowledgeBaseName: string | null): string =>
	codingAgentPrompt({
		action: "make-testset",
		facts: knowledgeBaseName
			? [{ label: "Knowledge base", value: knowledgeBaseName }]
			: [],
		openDecisions: knowledgeBaseName
			? TESTSET_OPEN_DECISIONS
			: ["The knowledge base", ...TESTSET_OPEN_DECISIONS],
	});
