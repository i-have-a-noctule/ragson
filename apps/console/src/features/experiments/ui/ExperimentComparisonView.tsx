import { useQuery } from "@tanstack/react-query";
import { IndexName } from "@/features/knowledge-bases";
import {
	strategyLabelOf,
	strategyUsesIndex,
	useStrategyDirectory,
} from "@/features/strategies";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { GitCompareArrowsIcon, SlidersIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import { experimentComparisonQueryOptions } from "../api/experiment-queries";
import {
	COMPARED_METRICS,
	formatDelta,
	trendOf,
} from "../model/experiment-comparison";
import { EstimatedCostNote } from "./EstimatedCostNote";

interface ExperimentComparisonViewProps {
	experimentId: string;
	baselineExperimentId: string;
}

function DeltaCell({
	metric,
	delta,
	isCostEstimated,
}: {
	metric: string;
	delta: number | undefined;
	isCostEstimated: boolean;
}) {
	if (delta === undefined) return <span className="muted">n/a</span>;
	return (
		<span className="metric-value" data-trend={trendOf(metric, delta)}>
			{formatDelta(metric, delta, isCostEstimated)}
		</span>
	);
}

export function ExperimentComparisonView({
	experimentId,
	baselineExperimentId,
}: ExperimentComparisonViewProps) {
	const directory = useStrategyDirectory();
	const comparisonQuery = useQuery(
		experimentComparisonQueryOptions(experimentId, baselineExperimentId),
	);

	if (comparisonQuery.isPending)
		return <Loader size="page" motion="duel" label="Loading the comparison" />;
	if (comparisonQuery.isError) {
		return (
			<Alert>
				<span>
					{messageOf(
						comparisonQuery.error,
						"Could not compare these experiments.",
					)}
				</span>
				{isRetryable(comparisonQuery.error) && (
					<Button
						type="button"
						variant="quiet"
						onClick={() => void comparisonQuery.refetch()}
					>
						Try again
					</Button>
				)}
			</Alert>
		);
	}
	const comparison = comparisonQuery.data;
	return (
		<section className="block" aria-labelledby="experiment-comparison-title">
			<div className="block-head">
				<h2 className="block-title" id="experiment-comparison-title">
					<GitCompareArrowsIcon className="title-icon" aria-hidden="true" />
					{comparison.comparison.name} vs {comparison.baseline.name}
				</h2>
				<p className="hint">
					Each value is {comparison.comparison.name} minus{" "}
					{comparison.baseline.name}, per architecture and index.
				</p>
			</div>
			{comparison.judge_changed && (
				<Alert tone="notice">
					These experiments used a different judge or different checks. Their
					scores are not comparable.
				</Alert>
			)}
			{comparison.scorecard_differences.length === 0 ? (
				<p className="hint">
					These experiments share no architecture and index pair.
				</p>
			) : (
				<Table>
					<caption className="sr-only">
						Metric differences per architecture and index
					</caption>
					<TableHeader>
						<TableRow>
							<TableHead scope="col" className="sticky-col" icon={SlidersIcon}>
								Architecture
							</TableHead>
							{COMPARED_METRICS.map(({ metric, label }) => (
								<TableHead key={metric} scope="col">
									{label}
								</TableHead>
							))}
						</TableRow>
					</TableHeader>
					<TableBody>
						{comparison.scorecard_differences.map((difference) => (
							<TableRow key={difference.contender_id}>
								<TableHead scope="row" className="sticky-col">
									{strategyLabelOf(directory, difference.strategy)}
									{strategyUsesIndex(directory, difference.strategy) && (
										<IndexName indexId={difference.index_id} />
									)}
									{difference.configuration_changed && (
										<span
											className="tag tag-warn"
											title="No baseline contender ran these settings, so the closest one with the same architecture and index stands in."
										>
											Settings differ
										</span>
									)}
								</TableHead>
								{COMPARED_METRICS.map(({ metric }) => (
									<TableCell key={metric}>
										<DeltaCell
											metric={metric}
											delta={difference.metric_deltas[metric]}
											isCostEstimated={difference.cost_is_estimated}
										/>
									</TableCell>
								))}
							</TableRow>
						))}
					</TableBody>
				</Table>
			)}
			{comparison.scorecard_differences.some(
				(difference) => difference.cost_is_estimated,
			) && <EstimatedCostNote isShown />}
		</section>
	);
}
