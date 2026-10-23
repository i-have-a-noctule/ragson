import type { RankedEntry, WalkthroughStage } from "./run-walkthrough";

const STAGE_DURATION_MS = 5200;
const REORDER_STAGE_DURATION_MS = 7600;
const REORDERING_KINDS: ReadonlySet<string> = new Set(["rerank", "judge"]);
export const GRAPH_HORIZONTAL_STRETCH = 1.45;

export const GRAPH_WIDTH = 640;
export const GRAPH_HEIGHT = 380;

export type TrackPosition = "done" | "current" | "todo";

export const stageDuration = (stage: WalkthroughStage) =>
	REORDERING_KINDS.has(stage.kind)
		? REORDER_STAGE_DURATION_MS
		: STAGE_DURATION_MS;

export const conceptName = (conceptPath: string) =>
	(conceptPath.split("/").at(-1) ?? conceptPath).replace(/\.md$/, "");

export const clipLabel = (text: string, limit: number) =>
	text.length > limit ? `${text.slice(0, limit - 1)}…` : text;

export function movementOf(entry: RankedEntry): {
	shift: number;
	text: string;
} {
	const shift =
		entry.previousRank === null ? 0 : entry.previousRank - entry.rank;
	if (shift > 0) return { shift, text: `up ${shift}` };
	if (shift < 0) return { shift, text: `down ${-shift}` };
	return { shift, text: "" };
}

export function graphPosition(
	index: number,
	count: number,
	radius: number,
	angleOffset: number,
) {
	const angle = angleOffset + (index / Math.max(count, 1)) * Math.PI * 2;
	return {
		x: GRAPH_WIDTH / 2 + Math.cos(angle) * radius * GRAPH_HORIZONTAL_STRETCH,
		y: GRAPH_HEIGHT / 2 + Math.sin(angle) * radius,
	};
}

export function trackPosition(
	index: number,
	stageIndex: number,
): TrackPosition {
	if (index < stageIndex) return "done";
	return index === stageIndex ? "current" : "todo";
}
