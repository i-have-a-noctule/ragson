import type { DraftMode, DraftStatus } from "./knowledge-base-draft-types";

export type DraftStep = "processing" | "review" | "failed" | "published";

const DRAFT_STEPS: Record<DraftStatus, DraftStep> = {
	pending: "processing",
	converting: "processing",
	composing: "processing",
	validating: "processing",
	ready: "review",
	publishing: "review",
	published: "published",
	failed: "failed",
};

export const draftStepOf = (status: DraftStatus) => DRAFT_STEPS[status];

interface ProcessingStage {
	status: DraftStatus;
	label: string;
}

const DOCUMENT_STAGES: readonly ProcessingStage[] = [
	{ status: "converting", label: "Convert to Markdown" },
	{ status: "composing", label: "Organise into concepts" },
	{ status: "validating", label: "Validate the OKF bundle" },
];

const IMPORT_STAGES: readonly ProcessingStage[] = [
	{ status: "validating", label: "Unpack and validate the OKF bundle" },
];

export const processingStagesFor = (mode: DraftMode) =>
	mode === "import_bundle" ? IMPORT_STAGES : DOCUMENT_STAGES;

export type StageState = "done" | "running" | "pending";

const STAGE_ORDER: readonly DraftStatus[] = [
	"pending",
	"converting",
	"composing",
	"validating",
	"ready",
];

export function stageStateOf(
	stage: DraftStatus,
	current: DraftStatus,
): StageState {
	const currentPosition = STAGE_ORDER.indexOf(current);
	const stagePosition = STAGE_ORDER.indexOf(stage);
	if (currentPosition === -1 || currentPosition > stagePosition) return "done";
	return currentPosition === stagePosition ? "running" : "pending";
}

export interface ProcessingStageView {
	key: string;
	label: string;
	state: StageState;
}

// A wire contract with rag_sdk/authoring/schemas.py (PROFILING_TABLES_STEP).
const PROFILING_TABLES_STEP = "profiling_tables";
const CONVERTING_STEP = "converting";

interface ProcessingStageInput {
	mode: DraftMode;
	status: DraftStatus;
	progressStep: string | null | undefined;
	profilesTables: boolean;
}

/**
 * The stages of a draft. When tables get profiles, Organise splits in two: the tables are profiled
 * first, then the documents are organised (FormatRoutedAuthoring in rag_sdk/authoring).
 */
export function processingStageViews({
	mode,
	status,
	progressStep,
	profilesTables,
}: ProcessingStageInput): ProcessingStageView[] {
	const stages = processingStagesFor(mode).map((stage) => ({
		key: stage.status,
		label: stage.label,
		state: stageStateOf(stage.status, status),
	}));
	if (!profilesTables || mode === "import_bundle") return stages;
	const composing = stageStateOf("composing", status);
	// Before the first profiling update the progress still names the conversion step.
	const isProfiling =
		composing === "running" &&
		(!progressStep ||
			progressStep === CONVERTING_STEP ||
			progressStep === PROFILING_TABLES_STEP);
	return stages.flatMap((stage) =>
		stage.key === "composing"
			? [
					{
						key: PROFILING_TABLES_STEP,
						label: "Profile tables for SQL",
						state: composing === "running" && !isProfiling ? "done" : composing,
					},
					{
						key: stage.key,
						label: "Organise documents into concepts",
						state: isProfiling ? "pending" : composing,
					},
				]
			: [stage],
	);
}

export function ignoredFilesNote(fileNames: readonly string[]): string {
	const subject =
		fileNames.length === 1
			? "1 file that is not a Markdown concept"
			: `${fileNames.length} files that are not Markdown concepts`;
	return `Left out ${subject}: ${fileNames.join(", ")}.`;
}
