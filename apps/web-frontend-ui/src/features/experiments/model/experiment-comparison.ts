import { MILLISECONDS_PER_SECOND } from "@/shared/lib/format";

const PERCENT = 100;
const RATE_DECIMAL_PLACES = 0;
const SECONDS_DECIMAL_PLACES = 1;
const MINUS_SIGN = "−";
export const LATENCY_METRIC = "latency_ms";

export const COMPARED_METRICS = [
	{ metric: "gate_pass_rate", label: "Passed checks" },
	{ metric: "correctness_probability", label: "Correct" },
	{ metric: "source_recall", label: "Source recall" },
	{ metric: LATENCY_METRIC, label: "Latency" },
] as const;

export type Trend = "better" | "worse" | "same";

const signed = (magnitude: string, delta: number) => {
	if (delta > 0) return `+${magnitude}`;
	if (delta < 0) return `${MINUS_SIGN}${magnitude}`;
	return magnitude;
};

export function formatDelta(metric: string, delta: number) {
	if (metric === LATENCY_METRIC) {
		return `${signed((Math.abs(delta) / MILLISECONDS_PER_SECOND).toFixed(SECONDS_DECIMAL_PLACES), delta)} s`;
	}
	return `${signed((Math.abs(delta) * PERCENT).toFixed(RATE_DECIMAL_PLACES), delta)}%`;
}

export function trendOf(metric: string, delta: number): Trend {
	if (delta === 0) return "same";
	const isLowerBetter = metric === LATENCY_METRIC;
	const hasDecreased = delta < 0;
	return hasDecreased === isLowerBetter ? "better" : "worse";
}

/** A difference from the baseline exists only when two or more architectures ran. */
export const comparesArchitectures = (
	scorecards: readonly { strategy: string }[],
) => new Set(scorecards.map((scorecard) => scorecard.strategy)).size > 1;
