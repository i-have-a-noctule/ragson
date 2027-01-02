import { formatSeconds } from "@/shared/lib/format";
import {
	ClockIcon,
	CoinsIcon,
	ScatterChartIcon,
	TrendingUpIcon,
} from "@/shared/ui/icons";
import { Panel } from "@/shared/ui/Panel";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import type {
	ContenderOutcome,
	FrontierPoint,
	PriceAxis,
	QualityFrontier,
	ScoringRule,
	Verdict,
} from "../model/experiment-types";
import { niceStep, PRICE_AXES, ticksOf } from "../model/price-chart";
import { formatCostPer100, formatQuality, outcomeOf } from "../model/verdict";
import { EstimatedCostNote } from "./EstimatedCostNote";
import { VerdictLoopLabel } from "./VerdictLoopLabel";

const WIDTH = 760;
const HEIGHT = 350;
const PLOT = { left: 64, right: 28, top: 36, bottom: 48 };
const CAPTION_TOP = 14;
const PRICE_HEADROOM = 1.15;
const QUALITY_PADDING = 0.04;
const PRICE_TICKS = 5;
const QUALITY_TICKS = 4;
const LABEL_GAP = 16;
const LABEL_OFFSET = 13;
// A label right of a point would run past the plot when the point is this close to the edge.
const LABEL_FLIP_DISTANCE = 170;

const formatPrice = (value: number, axis: PriceAxis, isEstimated: boolean) =>
	axis === "cost" ? formatCostPer100(value, isEstimated) : formatSeconds(value);

const formatPriceTick = (value: number, axis: PriceAxis) =>
	axis === "cost" ? formatCostPer100(value) : `${value / 1000} s`;

interface ChartPoint extends FrontierPoint {
	outcome: ContenderOutcome;
}

interface PlacedPoint {
	point: ChartPoint;
	x: number;
	y: number;
	labelY: number;
	isOnFrontier: boolean;
}

function QualityChart({
	points,
	frontier,
	axis,
	estimatedIds,
	labelOf,
	qualityLabel,
}: {
	points: readonly ChartPoint[];
	frontier: readonly ChartPoint[];
	axis: PriceAxis;
	estimatedIds: ReadonlySet<string>;
	labelOf: (outcome: ContenderOutcome) => string;
	qualityLabel: string;
}) {
	const highestPrice = Math.max(...points.map((point) => point.price));
	const priceStep = niceStep(highestPrice * PRICE_HEADROOM, PRICE_TICKS);
	const priceMax =
		Math.ceil((highestPrice * PRICE_HEADROOM) / priceStep) * priceStep ||
		priceStep;
	const qualities = points.map((point) => point.quality);
	const qualityLow = Math.max(0, Math.min(...qualities) - QUALITY_PADDING);
	const qualityHigh = Math.min(1, Math.max(...qualities) + QUALITY_PADDING);
	const qualitySpan = qualityHigh - qualityLow || QUALITY_PADDING;
	const qualityStep = niceStep(qualitySpan, QUALITY_TICKS);
	const plotWidth = WIDTH - PLOT.left - PLOT.right;
	const plotHeight = HEIGHT - PLOT.top - PLOT.bottom;
	const xOf = (price: number) => PLOT.left + (price / priceMax) * plotWidth;
	const yOf = (quality: number) =>
		PLOT.top + (1 - (quality - qualityLow) / qualitySpan) * plotHeight;
	const baseline = HEIGHT - PLOT.bottom;

	let previousLabelY = Number.NEGATIVE_INFINITY;
	const placed: PlacedPoint[] = [...points]
		.sort((first, second) => second.quality - first.quality)
		.map((point) => {
			const y = yOf(point.quality);
			const labelY = Math.max(y + 4, previousLabelY + LABEL_GAP);
			previousLabelY = labelY;
			return {
				point,
				x: xOf(point.price),
				y,
				labelY,
				isOnFrontier: frontier.includes(point),
			};
		});

	return (
		<svg
			className="quality-chart"
			viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
			role="img"
			aria-label={`${qualityLabel} against ${axis === "cost" ? "the price of 100 answers" : "mean latency"}, one point per contender`}
		>
			{ticksOf(qualityLow, qualityHigh, qualityStep).map((tick) => (
				<g key={`quality-${tick}`}>
					<line
						className="quality-chart-grid"
						x1={PLOT.left}
						x2={WIDTH - PLOT.right}
						y1={yOf(tick)}
						y2={yOf(tick)}
					/>
					<text
						className="quality-chart-tick"
						x={PLOT.left - 8}
						y={yOf(tick) + 4}
						textAnchor="end"
					>
						{`${Math.round(tick * 100)}%`}
					</text>
				</g>
			))}
			{ticksOf(0, priceMax, priceStep).map((tick) => (
				<text
					key={`price-${tick}`}
					className="quality-chart-tick"
					x={xOf(tick)}
					y={baseline + 20}
					textAnchor="middle"
				>
					{formatPriceTick(tick, axis)}
				</text>
			))}
			<line
				className="quality-chart-axis"
				x1={PLOT.left}
				x2={WIDTH - PLOT.right}
				y1={baseline}
				y2={baseline}
			/>
			<text
				className="quality-chart-caption"
				x={WIDTH - PLOT.right}
				y={HEIGHT - 6}
				textAnchor="end"
			>
				{axis === "cost"
					? "Price of 100 answers, lower is better"
					: "Mean latency, lower is better"}
			</text>
			<text className="quality-chart-caption" x={PLOT.left - 8} y={CAPTION_TOP}>
				{`${qualityLabel}, higher is better`}
			</text>
			{frontier.length > 1 && (
				<polyline
					className="quality-chart-frontier"
					points={frontier
						.map((point) => `${xOf(point.price)},${yOf(point.quality)}`)
						.join(" ")}
				/>
			)}
			{placed.map(({ point, x, y, labelY, isOnFrontier }) => {
				const isLabelLeft = x > WIDTH - PLOT.right - LABEL_FLIP_DISTANCE;
				return (
					<g
						key={point.contender_id}
						className="quality-chart-point"
						data-frontier={isOnFrontier || undefined}
					>
						<circle cx={x} cy={y} r={isOnFrontier ? 7 : 5.5}>
							<title>
								{`${labelOf(point.outcome)}: ${formatQuality(point.quality)}, ${formatPrice(point.price, axis, estimatedIds.has(point.contender_id))}`}
							</title>
						</circle>
						<text
							x={isLabelLeft ? x - LABEL_OFFSET : x + LABEL_OFFSET}
							y={labelY}
							textAnchor={isLabelLeft ? "end" : "start"}
						>
							{labelOf(point.outcome)}
						</text>
					</g>
				);
			})}
		</svg>
	);
}

/**
 * The price of quality: every contender placed by its quality against its cost or its latency,
 * with the frontier of contenders that no other one beats on both.
 */
export function PriceOfQualityPanel({
	verdict,
	frontier: frontierReport,
	names,
	estimatedIds,
	rule,
	axis,
	onAxisChange,
}: {
	verdict: Verdict;
	frontier: QualityFrontier;
	names: ReadonlyMap<string, string>;
	estimatedIds: ReadonlySet<string>;
	rule: ScoringRule;
	axis: PriceAxis;
	onAxisChange: (axis: PriceAxis) => void;
}) {
	const labelOf = (outcome: ContenderOutcome) =>
		names.get(outcome.contender_id) ?? outcome.contender_id;
	// The Scoreboard mean leaves failed runs out, so the same word would name two numbers.
	const qualityLabel =
		rule === "judge"
			? "Correct (a failed run counts as 0)"
			: "Passed (a failed run counts as 0)";
	const points: ChartPoint[] = frontierReport.points.flatMap((point) => {
		const outcome = outcomeOf(verdict, point.contender_id);
		return outcome ? [{ ...point, outcome }] : [];
	});
	const pointById = new Map(points.map((point) => [point.contender_id, point]));
	const chartPointOf = (contenderId: string) =>
		pointById.get(contenderId) ?? [];
	const frontier = frontierReport.frontier_contender_ids.flatMap(chartPointOf);
	const dominated = frontierReport.dominated.flatMap(
		({ contender_id: contenderId, by_contender_id: byContenderId }) => {
			const point = pointById.get(contenderId);
			const by = pointById.get(byContenderId);
			return point && by ? [{ point, by }] : [];
		},
	);
	const steps = frontierReport.steps.flatMap((step) => {
		const from = pointById.get(step.from_contender_id);
		const to = pointById.get(step.to_contender_id);
		return from && to ? [{ ...step, from, to }] : [];
	});
	const isEstimatedStep = ({
		from,
		to,
	}: {
		from: ChartPoint;
		to: ChartPoint;
	}) =>
		estimatedIds.has(from.contender_id) || estimatedIds.has(to.contender_id);
	const missing = frontierReport.missing_contender_ids.length;
	const priceWord = axis === "cost" ? "cost" : "time";
	return (
		<Panel
			icon={ScatterChartIcon}
			title={
				<VerdictLoopLabel concept="price_of_quality">
					The price of quality
				</VerdictLoopLabel>
			}
			titleId="experiment-price-of-quality-title"
			aside={
				<div
					className="segmented segmented-compact"
					role="radiogroup"
					aria-label="Compare quality with"
				>
					{PRICE_AXES.map((option) => (
						<label key={option.id}>
							<input
								type="radio"
								name="experiment_price_axis"
								checked={axis === option.id}
								onChange={() => onAxisChange(option.id)}
							/>
							{option.id === "cost" ? (
								<CoinsIcon size={14} aria-hidden="true" />
							) : (
								<ClockIcon size={14} aria-hidden="true" />
							)}
							{option.label}
						</label>
					))}
				</div>
			}
		>
			{points.length === 0 ? (
				<p className="hint">
					{axis === "cost"
						? "No contender reports a cost yet. Compare quality and latency instead."
						: "The chart appears when the first answers are scored."}
				</p>
			) : (
				<>
					<p className="verdict-details">
						{`Best quality at ${axis === "cost" ? "its price" : "its speed"}: ${frontier
							.map((point) => labelOf(point.outcome))
							.join(", ")}.`}{" "}
						{dominated.length > 0
							? `${dominated
									.map(
										({ point, by }) =>
											`${labelOf(point.outcome)} is not worth it next to ${labelOf(by.outcome)}`,
									)
									.join(
										"; ",
									)}: no better and ${axis === "cost" ? "no cheaper" : "no faster"}.`
							: "The dashed line joins them."}
					</p>
					<div className="quality-chart-scroll">
						<QualityChart
							points={points}
							frontier={frontier}
							axis={axis}
							estimatedIds={estimatedIds}
							labelOf={labelOf}
							qualityLabel={qualityLabel}
						/>
					</div>
					{steps.length > 0 && (
						<>
							<h3 className="inspector-heading">
								<TrendingUpIcon size={14} aria-hidden="true" />
								What each step up costs
							</h3>
							<Table className="verdict-table price-steps-table">
								<caption className="sr-only">
									The quality that each step up adds, and its price
								</caption>
								<TableHeader>
									<TableRow>
										<TableHead scope="col">Step</TableHead>
										<TableHead scope="col" className="num">
											Quality gain
										</TableHead>
										<TableHead scope="col" className="num">
											Extra {priceWord}
										</TableHead>
										<TableHead scope="col" className="num">
											Price per point
										</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{steps.map((step) => (
										<TableRow
											key={`${step.from.contender_id}-${step.to.contender_id}`}
										>
											<TableCell>
												{labelOf(step.from.outcome)} to{" "}
												{labelOf(step.to.outcome)}
											</TableCell>
											<TableCell className="num mc-mono">
												+{step.quality_gain_points.toFixed(1)} pts
											</TableCell>
											<TableCell className="num mc-mono">
												+
												{formatPrice(
													step.extra_price,
													axis,
													isEstimatedStep(step),
												)}
											</TableCell>
											<TableCell className="num mc-mono">
												{formatPrice(
													step.price_per_point,
													axis,
													isEstimatedStep(step),
												)}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</>
					)}
				</>
			)}
			<EstimatedCostNote isShown={axis === "cost" && estimatedIds.size > 0} />
			{missing > 0 && points.length > 0 && (
				<p className="hint">
					{missing === 1
						? `One contender is not on the chart: it has no ${axis === "cost" ? "cost" : "latency"} or quality yet.`
						: `${missing} contenders are not on the chart: they have no ${axis === "cost" ? "cost" : "latency"} or quality yet.`}
				</p>
			)}
		</Panel>
	);
}
