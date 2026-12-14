import type { components } from "@/shared/api/schema.gen";
import { formatInt } from "./format";

export type ProgressUpdate = components["schemas"]["ProgressUpdate"];

export const PERCENT_MAX = 100;
const COUNTED_STEP_MINIMUM = 2;
export const STARTING_CAPTION = "Starting";

export function progressPercent(
	progress: ProgressUpdate | null | undefined,
): number | null {
	if (!progress) return null;
	if (progress.total === 0) return PERCENT_MAX;
	return Math.min(PERCENT_MAX, (progress.done / progress.total) * PERCENT_MAX);
}

export function progressCaption(
	progress: ProgressUpdate | null | undefined,
	stepLabels: Readonly<Record<string, string>>,
): string {
	if (!progress) return STARTING_CAPTION;
	const label = stepLabels[progress.step] ?? progress.step;
	const showsCounts = progress.total >= COUNTED_STEP_MINIMUM;
	return showsCounts
		? `${label} · ${formatInt(progress.done)} / ${formatInt(progress.total)}`
		: label;
}
