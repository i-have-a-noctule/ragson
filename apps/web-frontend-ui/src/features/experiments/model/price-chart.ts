import type { PriceAxis } from "./experiment-types";

export const PRICE_AXIS_IDS = [
	"cost",
	"latency",
] as const satisfies readonly PriceAxis[];

export const PRICE_AXES: readonly { id: PriceAxis; label: string }[] = [
	{ id: "cost", label: "Quality and cost" },
	{ id: "latency", label: "Quality and latency" },
];

const NICE_FACTORS = [1, 2, 5, 10];

/** A round tick step (1, 2 or 5 times a power of ten) that splits a span into about `count` parts. */
export function niceStep(span: number, count: number): number {
	if (!(span > 0)) return 1;
	const raw = span / count;
	const power = 10 ** Math.floor(Math.log10(raw));
	const factor = NICE_FACTORS.find((nice) => raw / power <= nice) ?? 10;
	return factor * power;
}

/** The ticks from the first multiple of `step` at or above `low` up to `high`. */
export function ticksOf(low: number, high: number, step: number): number[] {
	const first = Math.ceil(low / step - 1e-9);
	const last = Math.floor(high / step + 1e-9);
	return Array.from({ length: Math.max(0, last - first + 1) }, (_, offset) =>
		Number(((first + offset) * step).toPrecision(12)),
	);
}
