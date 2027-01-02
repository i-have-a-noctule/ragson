import {
	estimated,
	formatCost,
	MILLISECONDS_PER_SECOND,
} from "@/shared/lib/format";

const PERCENT = 100;
const RATE_DECIMAL_PLACES = 0;
const SECONDS_DECIMAL_PLACES = 1;
const MINUS_SIGN = "−";
export const LATENCY_METRIC = "latency_ms";
export const COST_METRIC = "cost_usd";
const LOWER_IS_BETTER_METRICS: ReadonlySet<string> = new Set([
	LATENCY_METRIC,
	COST_METRIC,
]);

export const COMPARED_METRICS = [
	{ metric: "gate_pass_rate", label: "Passed checks" },
	{ metric: "correctness_probability", label: "Correct" },
	{ metric: "source_recall", label: "Source recall" },
	{ metric: LATENCY_METRIC, label: "Latency" },
	{ metric: COST_METRIC, label: "Cost" },
] as const;

export type Trend = "better" | "worse" | "same";

const signed = (magnitude: string, delta: number) => {
	if (delta > 0) return `+${magnitude}`;
	if (delta < 0) return `${MINUS_SIGN}${magnitude}`;
	return magnitude;
};

export function formatDelta(
	metric: string,
	delta: number,
	isCostEstimated = false,
) {
	if (metric === LATENCY_METRIC) {
		return `${signed((Math.abs(delta) / MILLISECONDS_PER_SECOND).toFixed(SECONDS_DECIMAL_PLACES), delta)} s`;
	}
	if (metric === COST_METRIC)
		return estimated(
			signed(formatCost(Math.abs(delta)), delta),
			isCostEstimated,
		);
	return `${signed((Math.abs(delta) * PERCENT).toFixed(RATE_DECIMAL_PLACES), delta)}%`;
}

export function trendOf(metric: string, delta: number): Trend {
	if (delta === 0) return "same";
	const isLowerBetter = LOWER_IS_BETTER_METRICS.has(metric);
	const hasDecreased = delta < 0;
	return hasDecreased === isLowerBetter ? "better" : "worse";
}

/** A difference from the baseline exists only when two or more architectures ran. */
