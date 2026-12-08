/** What quality is paid with on the price of quality chart. */
export const PRICE_AXIS_IDS = ["cost", "latency"] as const;

export type PriceAxis = (typeof PRICE_AXIS_IDS)[number];

export const PRICE_AXES: readonly { id: PriceAxis; label: string }[] = [
	{ id: "cost", label: "Quality and cost" },
	{ id: "latency", label: "Quality and latency" },
];

/** One contender on the chart: its price across, its quality up. */
export interface FrontierPoint {
	contenderId: string;
	price: number;
	quality: number;
}

export interface DominatedPoint<Point extends FrontierPoint> {
	point: Point;
	/** A contender that is no worse on quality and no higher in price. */
	by: Point;
}

export interface QualityFrontier<Point extends FrontierPoint> {
	/** The points no other point beats on both quality and price, cheapest first. */
	frontier: Point[];
	dominated: DominatedPoint<Point>[];
}

export function qualityFrontier<Point extends FrontierPoint>(
	points: readonly Point[],
): QualityFrontier<Point> {
	const ordered = [...points].sort(
		(first, second) =>
			first.price - second.price || second.quality - first.quality,
	);
	const frontier: Point[] = [];
	for (const point of ordered) {
		const top = frontier.at(-1);
		if (!top || point.quality > top.quality) frontier.push(point);
	}
	const dominated = ordered.flatMap((point) => {
		if (frontier.includes(point)) return [];
		const by = ordered.find(
			(other) =>
				other !== point &&
				other.price <= point.price &&
				other.quality >= point.quality,
		);
		return by ? [{ point, by }] : [];
	});
	return { frontier, dominated };
}

/** One step up the frontier: the quality it adds and what each point of quality costs. */
export interface FrontierStep<Point extends FrontierPoint> {
	from: Point;
	to: Point;
	/** In points: a fraction of 1 times 100. */
	qualityGainPoints: number;
	extraPrice: number;
	pricePerPoint: number;
}

const POINTS_PER_UNIT = 100;

export function frontierSteps<Point extends FrontierPoint>(
	frontier: readonly Point[],
): FrontierStep<Point>[] {
	return frontier.slice(1).map((to, position) => {
		const from = frontier[position];
		const qualityGainPoints = (to.quality - from.quality) * POINTS_PER_UNIT;
		const extraPrice = to.price - from.price;
		return {
			from,
			to,
			qualityGainPoints,
			extraPrice,
			pricePerPoint: extraPrice / qualityGainPoints,
		};
	});
}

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
