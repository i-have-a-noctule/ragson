import type { DraftStatus } from "./knowledge-base-draft-types";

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

export const PROCESSING_STAGES = [
	{ status: "converting", label: "Convert to Markdown" },
	{ status: "composing", label: "Organise into topics" },
	{ status: "validating", label: "Validate the OKF bundle" },
] as const satisfies readonly { status: DraftStatus; label: string }[];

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
