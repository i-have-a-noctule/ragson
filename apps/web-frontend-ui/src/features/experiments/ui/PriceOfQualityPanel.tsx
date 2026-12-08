import { Clock, Coins, ScatterChart, TrendingUp } from "lucide-react";
import { useStrategyDirectory } from "@/features/strategies";
import { formatCost, formatSeconds } from "@/shared/lib/format";
import { Panel } from "@/shared/ui/Panel";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	type FrontierPoint,
	frontierSteps,
	niceStep,
	PRICE_AXES,
	type PriceAxis,
	qualityFrontier,
	ticksOf,
} from "../model/quality-frontier";
import { contenderLabel, type ScoringRule } from "../model/tournament";
import {
	type ContenderOutcome,
	formatQuality,
	type Verdict,
} from "../model/verdict";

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

const priceOf = (outcome: ContenderOutcome, axis: PriceAxis) =>
	axis === "cost" ? outcome.costUsd : outcome.latencyMs;

const formatPrice = (value: number, axis: PriceAxis) =>
	axis === "cost" ? formatCost(value) : formatSeconds(value);

const formatPriceTick = (value: number, axis: PriceAxis) =>
	axis === "cost" ? `$${value}` : `${value / 1000} s`;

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
	labelOf,
	qualityLabel,
}: {
	points: readonly ChartPoint[];
	frontier: readonly ChartPoint[];
	axis: PriceAxis;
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
			aria-label={`${qualityLabel} against ${axis === "cost" ? "cost per question" : "mean latency"}, one point per contender`}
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
					? "Cost per question, lower is better"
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
						key={point.contenderId}
						className="quality-chart-point"
						data-frontier={isOnFrontier || undefined}
					>
						<circle cx={x} cy={y} r={isOnFrontier ? 7 : 5.5}>
							<title>
								{`${labelOf(point.outcome)}: ${formatQuality(point.quality)}, ${formatPrice(point.price, axis)}`}
							</title>
						</circle>
						<text
							x={isLabelLeft ? x - LABEL_OFFSET : x + LABEL_OFFSET}
							y={labelY}
							textAnchor={isLabelLeft ? "end" : "start"}
						>
							{`${point.outcome.number}. ${labelOf(point.outcome)}`}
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
	rule,
	axis,
	onAxisChange,
}: {
	verdict: Verdict;
	rule: ScoringRule;
	axis: PriceAxis;
	onAxisChange: (axis: PriceAxis) => void;
}) {
	const directory = useStrategyDirectory();
	const labelOf = (outcome: ContenderOutcome) =>
		contenderLabel(outcome.contender, directory);
	const qualityLabel = rule === "judge" ? "Correct" : "Passed";
	const points: ChartPoint[] = verdict.rows.flatMap((outcome) => {
		const price = priceOf(outcome, axis);
		if (outcome.quality === null || price === null) return [];
		return [
			{
				contenderId: outcome.contender.contender_id,
				price,
				quality: outcome.quality,
				outcome,
			},
		];
	});
	const { frontier, dominated } = qualityFrontier(points);
	const steps = frontierSteps(frontier);
	const missing = verdict.rows.length - points.length;
	const priceWord = axis === "cost" ? "cost" : "time";
	return (
		<Panel
			icon={ScatterChart}
			title="Evidence: the price of quality"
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
								<Coins size={14} aria-hidden="true" />
							) : (
								<Clock size={14} aria-hidden="true" />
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
						{`${frontier.length} ${frontier.length === 1 ? "contender is" : "contenders are"} on the frontier: ${frontier
							.map((point) => labelOf(point.outcome))
							.join(", ")}.`}{" "}
						{dominated.length > 0
							? `${dominated
									.map(
										({ point, by }) =>
											`${labelOf(point.outcome)} is dominated by ${labelOf(by.outcome)}`,
									)
									.join(
										"; ",
									)}: no better and ${axis === "cost" ? "no cheaper" : "no faster"}.`
							: "No contender is dominated."}
					</p>
					<QualityChart
						points={points}
						frontier={frontier}
						axis={axis}
						labelOf={labelOf}
						qualityLabel={qualityLabel}
					/>
					{steps.length > 0 && (
						<>
							<h3 className="inspector-heading">
								<TrendingUp size={14} aria-hidden="true" />
								Price of each step up the frontier
							</h3>
							<Table className="verdict-table price-steps-table">
								<caption className="sr-only">
									The quality each step up the frontier adds, and its price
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
											key={`${step.from.contenderId}-${step.to.contenderId}`}
										>
											<TableCell>
												{labelOf(step.from.outcome)} to{" "}
												{labelOf(step.to.outcome)}
											</TableCell>
											<TableCell className="num mc-mono">
												+{step.qualityGainPoints.toFixed(1)} pts
											</TableCell>
											<TableCell className="num mc-mono">
												+{formatPrice(step.extraPrice, axis)}
											</TableCell>
											<TableCell className="num mc-mono">
												{formatPrice(step.pricePerPoint, axis)}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</>
					)}
				</>
			)}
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
