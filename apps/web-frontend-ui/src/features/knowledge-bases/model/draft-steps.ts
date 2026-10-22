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

export function ignoredFilesNote(fileNames: readonly string[]): string {
	const subject =
		fileNames.length === 1
			? "1 file that is not a Markdown concept"
			: `${fileNames.length} files that are not Markdown concepts`;
	return `Left out ${subject}: ${fileNames.join(", ")}.`;
}
