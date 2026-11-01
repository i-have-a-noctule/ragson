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
