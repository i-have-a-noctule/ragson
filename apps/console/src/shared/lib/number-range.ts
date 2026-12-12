export interface NumberRange {
	minimum: number;
	maximum: number;
	step: number;
}

export interface RecommendedBand {
	low: number;
	high: number;
}

const decimalsOf = (step: number) => (String(step).split(".")[1] ?? "").length;

export const clampToRange = (range: NumberRange, value: number) =>
	Math.min(range.maximum, Math.max(range.minimum, value));

export function percentAlong(range: NumberRange, value: number): number {
	const span = range.maximum - range.minimum;
	if (span <= 0) return 0;
	return ((clampToRange(range, value) - range.minimum) / span) * 100;
}

// Snaps to the step grid and rounds away float noise, so 0.75 + 0.05 reads 0.8, not 0.8000000000000002.
export function steppedValue(
	range: NumberRange,
	value: number,
	direction: 1 | -1,
): number {
	const snapped = Math.round(value / range.step) * range.step;
	const next = clampToRange(range, snapped + direction * range.step);
	return Number(next.toFixed(decimalsOf(range.step)));
}

export type WholeNumberRead =
	| { ok: true; value: number }
	| { ok: false; message: string };

const WHOLE_NUMBER_PATTERN = /^\d+$/;

/** Reads typed text as a whole number inside the range, or says which numbers are allowed. */
export function readWholeNumber(
	text: string,
	range: NumberRange,
	label: string,
): WholeNumberRead {
	const trimmedText = text.trim();
	const value = Number(trimmedText);
	const isWholeNumberInRange =
		WHOLE_NUMBER_PATTERN.test(trimmedText) &&
		value >= range.minimum &&
		value <= range.maximum;
	return isWholeNumberInRange
		? { ok: true, value }
		: {
				ok: false,
				message: `${label} must be a whole number from ${range.minimum} to ${range.maximum}.`,
			};
}
