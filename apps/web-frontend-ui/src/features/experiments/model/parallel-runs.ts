import type { NumberRange } from "@/shared/lib/number-range";
import type { ExecutionDefaults } from "./experiment-types";

const PARALLEL_RUNS_MINIMUM = 1;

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
	const value = Number(text);
	const isWholeNumberInRange =
		text.trim() !== "" &&
		Number.isInteger(value) &&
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
