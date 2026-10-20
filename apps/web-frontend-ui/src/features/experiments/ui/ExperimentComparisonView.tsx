import { useQuery } from "@tanstack/react-query";
import { strategyInfo } from "@/features/strategies";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { experimentComparisonQueryOptions } from "../api/experiment-queries";
import {
	COMPARED_METRICS,
	formatDelta,
	trendOf,
} from "../model/experiment-comparison";

interface ExperimentComparisonViewProps {
	experimentId: string;
	baselineExperimentId: string;
}

function DeltaCell({
	metric,
	delta,
}: {
	metric: string;
	delta: number | undefined;
}) {
	if (delta === undefined) return <span className="muted">n/a</span>;
	return (
		<span className="metric-value" data-trend={trendOf(metric, delta)}>
			{formatDelta(metric, delta)}
		</span>
	);
}

export function ExperimentComparisonView({
	experimentId,
	baselineExperimentId,
}: ExperimentComparisonViewProps) {
	const comparisonQuery = useQuery(
		experimentComparisonQueryOptions(experimentId, baselineExperimentId),
	);

	if (comparisonQuery.isPending)
		return <span className="skeleton skeleton-node" />;
	if (comparisonQuery.isError) {
		return (
			<Alert>
				<span>
					{messageOf(
						comparisonQuery.error,
						"Could not compare these experiments.",
					)}
				</span>
				<button
					type="button"
					className="btn btn-quiet"
					onClick={() => void comparisonQuery.refetch()}
				>
					Try again
				</button>
			</Alert>
		);
	}
	const comparison = comparisonQuery.data;
	return (
		<section className="block" aria-labelledby="experiment-comparison-title">
			<div className="block-head">
				<h2 className="block-title" id="experiment-comparison-title">
					{comparison.comparison.name} vs {comparison.baseline.name}
				</h2>
				<p className="hint">
					Each value is {comparison.comparison.name} minus{" "}
					{comparison.baseline.name}, per architecture and index.
				</p>
			</div>
			{comparison.scorecard_differences.length === 0 ? (
				<p className="hint">
					These experiments share no architecture and index pair.
				</p>
			) : (
				<div className="table-scroll">
					<table className="scoreboard">
						<caption className="sr-only">
							Metric differences per architecture and index
						</caption>
						<thead>
							<tr>
								<th scope="col" className="sticky-col">
									Architecture
								</th>
								{COMPARED_METRICS.map(({ metric, label }) => (
									<th key={metric} scope="col">
										{label}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{comparison.scorecard_differences.map((difference) => (
								<tr key={`${difference.strategy}|${difference.index_id}`}>
									<th scope="row" className="sticky-col">
										{strategyInfo(difference.strategy).label}
										<span className="index-chip">{difference.index_id}</span>
									</th>
									{COMPARED_METRICS.map(({ metric }) => (
										<td key={metric}>
											<DeltaCell
												metric={metric}
												delta={difference.metric_deltas[metric]}
											/>
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</section>
	);
}
