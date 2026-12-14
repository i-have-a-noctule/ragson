import type { NumberRange } from "@/shared/lib/number-range";
import type { ExecutionDefaults } from "./experiment-types";

const PARALLEL_RUNS_MINIMUM = 1;
const WHOLE_NUMBER_PATTERN = /^\d+$/;

export type ParallelRunsRead =
	| { ok: true; value: number }
	| { ok: false; message: string };

export const parallelRunsRange = (
	defaults: ExecutionDefaults,
): NumberRange => ({
	minimum: PARALLEL_RUNS_MINIMUM,
	maximum: defaults.maximum_concurrent_runs,
	step: 1,
});

export function readParallelRuns(
	text: string,
	defaults: ExecutionDefaults,
): ParallelRunsRead {
	const trimmedText = text.trim();
	const value = Number(trimmedText);
	const isWholeNumberInRange =
		WHOLE_NUMBER_PATTERN.test(trimmedText) &&
		value >= PARALLEL_RUNS_MINIMUM &&
		value <= defaults.maximum_concurrent_runs;
	if (!isWholeNumberInRange) {
		return {
			ok: false,
			message: `Parallel runs must be a whole number from ${PARALLEL_RUNS_MINIMUM} to ${defaults.maximum_concurrent_runs}.`,
		};
	}
	return { ok: true, value };
}

/** The value the request sends: null keeps the server default. */
export function parallelRunsOverride(
	value: number,
	defaults: ExecutionDefaults,
): number | null {
	return value === defaults.max_concurrent_runs ? null : value;
}
