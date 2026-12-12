import type { NumberRange, RecommendedBand } from "@/shared/lib/number-range";
import { lowerBoundOf } from "./parameter-fields";
import type { ParameterSpec } from "./strategy-types";

const FLOAT_STEP = 0.05;
const INTEGER_STEP = 1;
const RECOMMENDED_RANGE_PATTERN =
	/^(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?$/;

export const stepOf = (spec: ParameterSpec) =>
	spec.type === "integer" ? INTEGER_STEP : FLOAT_STEP;

export function parseRecommendedRange(text: string): RecommendedBand | null {
	const match = RECOMMENDED_RANGE_PATTERN.exec(text.trim());
	if (!match) return null;
	const low = Number(match[1]);
	const high = match[2] === undefined ? low : Number(match[2]);
	return { low, high };
}

export function railBoundsOf(spec: ParameterSpec): NumberRange | null {
	const lowerBound = lowerBoundOf(spec);
	if (spec.type === "boolean" || lowerBound === null || spec.maximum == null) {
		return null;
	}
	const step = stepOf(spec);
	const minimum =
		spec.exclusive_minimum != null ? lowerBound + step : lowerBound;
	return { minimum, maximum: spec.maximum, step };
}
