import {
	type NumberRange,
	readWholeNumber,
	type WholeNumberRead,
} from "@/shared/lib/number-range";
import type { ExecutionDefaults } from "./experiment-types";

const CALL_ATTEMPTS_MINIMUM = 1;
export const CALL_ATTEMPTS_LABEL = "Attempts per model call";

export const callAttemptsRange = (
	defaults: ExecutionDefaults,
): NumberRange => ({
	minimum: CALL_ATTEMPTS_MINIMUM,
	maximum: defaults.maximum_provider_max_attempts,
	step: 1,
});

export const readCallAttempts = (
	text: string,
	defaults: ExecutionDefaults,
): WholeNumberRead =>
	readWholeNumber(text, callAttemptsRange(defaults), CALL_ATTEMPTS_LABEL);

/** The value the request sends: null keeps the default of the Models screen. */
export function callAttemptsOverride(
	value: number,
	defaults: ExecutionDefaults,
): number | null {
	return value === defaults.provider_max_attempts ? null : value;
}
