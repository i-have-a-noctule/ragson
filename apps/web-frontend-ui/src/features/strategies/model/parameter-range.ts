import { lowerBoundOf } from "./parameter-fields";
import type { ParameterSpec } from "./strategy-types";

const FLOAT_STEP = 0.05;
const INTEGER_STEP = 1;
const RECOMMENDED_RANGE_PATTERN =
	/^(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?$/;

export interface RecommendedRange {
	low: number;
	high: number;
}

export interface RailBounds {
	minimum: number;
	maximum: number;
	step: number;
}

export interface RailMarks {
	band: { start: number; end: number } | null;
	defaultAt: number;
}

export type RangeStanding = "below" | "inside" | "above";

export const STANDING_LABELS: Record<RangeStanding, string> = {
	below: "Below the recommended range",
	inside: "Inside the recommended range",
	above: "Above the recommended range",
};

export const stepOf = (spec: ParameterSpec) =>
	spec.type === "integer" ? INTEGER_STEP : FLOAT_STEP;

export function parseRecommendedRange(text: string): RecommendedRange | null {
	const match = RECOMMENDED_RANGE_PATTERN.exec(text.trim());
	if (!match) return null;
	const low = Number(match[1]);
	const high = match[2] === undefined ? low : Number(match[2]);
	return { low, high };
}

export function railBoundsOf(spec: ParameterSpec): RailBounds | null {
	const lowerBound = lowerBoundOf(spec);
	if (spec.type === "boolean" || lowerBound === null || spec.maximum == null) {
		return null;
	}
	const step = stepOf(spec);
	const minimum =
		spec.exclusive_minimum != null ? lowerBound + step : lowerBound;
	return { minimum, maximum: spec.maximum, step };
}

export function percentAlong(bounds: RailBounds, value: number): number {
	const span = bounds.maximum - bounds.minimum;
	if (span <= 0) return 0;
	const percent = ((value - bounds.minimum) / span) * 100;
	return Math.min(100, Math.max(0, percent));
}

export function railMarksOf(
	spec: ParameterSpec,
	bounds: RailBounds,
): RailMarks {
	const recommended = parseRecommendedRange(spec.recommended_range);
	return {
		band: recommended && {
			start: percentAlong(bounds, recommended.low),
			end: percentAlong(bounds, recommended.high),
		},
		defaultAt: percentAlong(bounds, Number(spec.default)),
	};
}

export function standingOf(
	spec: ParameterSpec,
	value: number,
): RangeStanding | null {
	const recommended = parseRecommendedRange(spec.recommended_range);
	if (!recommended) return null;
	if (value < recommended.low) return "below";
	if (value > recommended.high) return "above";
	return "inside";
}
