import {
	PERCENT_MAX,
	type ProgressUpdate,
	progressCaption,
	progressPercent,
} from "@/shared/lib/progress";

// Step names are a wire contract with the server (ragson_sdk/authoring/schemas.py,
// ragson_sdk/ingestion/schemas.py, ragson_sdk/entity_graphs and knowledge_base_drafts/schemas.py).
export const PROGRESS_STEP_LABELS = {
	parsing: "Reading documents",
	converting: "Converting documents",
	clustering: "Grouping topics",
	planning_folders: "Planning folders",
	cataloguing: "Cataloguing files",
	writing: "Writing the knowledge base",
	profiling_tables: "Profiling tables",
	validating: "Validating the bundle",
	chunking: "Chunking concepts",
	chunk_context: "Writing chunk contexts",
	embedding_batch: "Waiting for the provider batch",
	embedding: "Embedding chunks",
	linking: "Linking concepts",
	extracting_facts: "Finding the facts",
	embedding_facts: "Embedding the facts",
	connecting_names: "Connecting similar names",
	writing_graph: "Writing the graph",
} as const satisfies Record<string, string>;

export const knowledgeBaseProgressCaption = (
	progress: ProgressUpdate | null | undefined,
) => progressCaption(progress, PROGRESS_STEP_LABELS);

const INDEX_BUILD_STEPS: readonly string[] = [
	"parsing",
	"converting",
	"profiling_tables",
	"chunking",
	"chunk_context",
	"embedding_batch",
	"embedding",
	"linking",
] satisfies (keyof typeof PROGRESS_STEP_LABELS)[];

export function indexBuildPercent(
	progress: ProgressUpdate | null | undefined,
): number | null {
	const stepPercent = progressPercent(progress);
	if (!progress || stepPercent === null) return stepPercent;
	const stepIndex = INDEX_BUILD_STEPS.indexOf(progress.step);
	if (stepIndex === -1) return stepPercent;
	const stepsCompleted = stepIndex + stepPercent / PERCENT_MAX;
	return (stepsCompleted / INDEX_BUILD_STEPS.length) * PERCENT_MAX;
}

export const isWaitingForProviderBatch = (
	progress: ProgressUpdate | null | undefined,
) => progress?.step === "embedding_batch";
