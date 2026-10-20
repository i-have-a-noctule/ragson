import { type StrategyName, strategyInfo } from "@/features/strategies";
import { formatInt, formatPercent, formatSeconds } from "@/shared/lib/format";
import type {
	MetricSummary,
	StrategyScorecard,
} from "../model/experiment-types";

interface ScorecardTableProps {
	scorecards: StrategyScorecard[];
	baselineStrategy: StrategyName;
}

function MetricText({
	metric,
	format,
}: {
	metric: MetricSummary | undefined;
	format: (fraction: number) => string;
}) {
	if (!metric) return <span className="muted">n/a</span>;
	const interval = `${format(metric.confidence_interval_low)} to ${format(metric.confidence_interval_high)}`;
	return (
		<span
			className="metric-value"
			title={`95% confidence interval: ${interval}`}
		>
			{format(metric.mean)}
		</span>
	);
}

function DifferenceText({
	scorecard,
	baseline,
}: {
	scorecard: StrategyScorecard;
	baseline: string;
}) {
	if (scorecard.strategy === baseline)
		return <span className="muted">baseline</span>;
	const difference =
		scorecard.difference_from_baseline?.correctness_probability;
	if (!difference) return <span className="muted">n/a</span>;
	const sign = difference.mean > 0 ? "+" : "";
	return (
		<span className="metric-value">
			{sign}
			{formatPercent(difference.mean)}
		</span>
	);
}

export function ScorecardTable({
	scorecards,
	baselineStrategy,
}: ScorecardTableProps) {
	return (
		<div className="table-scroll">
			<table className="scoreboard">
				<caption className="sr-only">Scorecard per architecture</caption>
				<thead>
					<tr>
						<th scope="col" className="sticky-col">
							Architecture
						</th>
						<th scope="col">Answers</th>
						<th scope="col">Passed checks</th>
						<th scope="col">Correct</th>
						<th scope="col">Source recall</th>
						<th scope="col">Latency</th>
						<th scope="col">
							Correct vs {strategyInfo(baselineStrategy).shortLabel}
						</th>
					</tr>
				</thead>
				<tbody>
					{scorecards.map((scorecard) => (
						<tr key={`${scorecard.strategy}|${scorecard.index_id}`}>
							<th scope="row" className="sticky-col">
								{strategyInfo(scorecard.strategy).label}
								<span className="index-chip">{scorecard.index_id}</span>
							</th>
							<td>
								{formatInt(scorecard.metrics.gate_pass_rate?.sample_count ?? 0)}
							</td>
							<td>
								<MetricText
									metric={scorecard.metrics.gate_pass_rate}
									format={formatPercent}
								/>
							</td>
							<td>
								<MetricText
									metric={scorecard.metrics.correctness_probability}
									format={formatPercent}
								/>
							</td>
							<td>
								<MetricText
									metric={scorecard.metrics.source_recall}
									format={formatPercent}
								/>
							</td>
							<td>
								<MetricText
									metric={scorecard.metrics.latency_ms}
									format={formatSeconds}
								/>
							</td>
							<td>
								<DifferenceText
									scorecard={scorecard}
									baseline={baselineStrategy}
								/>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
