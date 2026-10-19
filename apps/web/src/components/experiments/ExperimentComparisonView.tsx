import { useCallback, useEffect, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { compareExperiments, messageOf } from '@/lib/api';
import type { ExperimentComparison } from '@/lib/experiments/schemas';
import { MILLISECONDS_PER_SECOND } from '@/lib/format';
import { strategyInfo } from '@/lib/strategies';

const PERCENT = 100;
const RATE_DECIMAL_PLACES = 0;
const SECONDS_DECIMAL_PLACES = 1;
const MINUS_SIGN = '−';
const LATENCY_METRIC = 'latency_ms';
const COMPARED_METRICS = [
	{ metric: 'gate_pass_rate', label: 'Passed checks' },
	{ metric: 'correctness_probability', label: 'Correct' },
	{ metric: 'source_recall', label: 'Source recall' },
	{ metric: LATENCY_METRIC, label: 'Latency' },
] as const;

type Trend = 'better' | 'worse' | 'same';

type ComparisonState =
	| { status: 'loading' }
	| { status: 'ready'; comparison: ExperimentComparison }
	| { status: 'failed'; message: string };

interface ExperimentComparisonViewProps {
	experimentId: string;
	baselineExperimentId: string;
}

const signed = (magnitude: string, delta: number) => {
	if (delta > 0) return `+${magnitude}`;
	if (delta < 0) return `${MINUS_SIGN}${magnitude}`;
	return magnitude;
};

function formatDelta(metric: string, delta: number) {
	if (metric === LATENCY_METRIC) {
		return `${signed((Math.abs(delta) / MILLISECONDS_PER_SECOND).toFixed(SECONDS_DECIMAL_PLACES), delta)} s`;
	}
	return `${signed((Math.abs(delta) * PERCENT).toFixed(RATE_DECIMAL_PLACES), delta)}%`;
}

function trendOf(metric: string, delta: number): Trend {
	if (delta === 0) return 'same';
	const isLowerBetter = metric === LATENCY_METRIC;
	const hasDecreased = delta < 0;
	return hasDecreased === isLowerBetter ? 'better' : 'worse';
}

function DeltaCell({ metric, delta }: { metric: string; delta: number | undefined }) {
	if (delta === undefined) return <span className="muted">n/a</span>;
	return (
		<span className="metric-value" data-trend={trendOf(metric, delta)}>
			{formatDelta(metric, delta)}
		</span>
	);
}

export function ExperimentComparisonView({ experimentId, baselineExperimentId }: ExperimentComparisonViewProps) {
	const [state, setState] = useState<ComparisonState>({ status: 'loading' });

	const load = useCallback(async () => {
		setState({ status: 'loading' });
		try {
			setState({ status: 'ready', comparison: await compareExperiments(experimentId, baselineExperimentId) });
		} catch (error) {
			setState({ status: 'failed', message: messageOf(error, 'Could not compare these experiments.') });
		}
	}, [experimentId, baselineExperimentId]);

	useEffect(() => {
		void load();
	}, [load]);

	if (state.status === 'loading') return <span className="skeleton skeleton-node" />;
	if (state.status === 'failed') {
		return (
			<Alert>
				<span>{state.message}</span>
				<button type="button" className="btn btn-quiet" onClick={() => void load()}>
					Try again
				</button>
			</Alert>
		);
	}
	const { comparison } = state;
	return (
		<section className="block" aria-labelledby="experiment-comparison-title">
			<div className="block-head">
				<h2 className="block-title" id="experiment-comparison-title">
					{comparison.comparison.name} vs {comparison.baseline.name}
				</h2>
				<p className="hint">
					Each value is {comparison.comparison.name} minus {comparison.baseline.name}, per architecture and index.
				</p>
			</div>
			{comparison.scorecard_differences.length === 0 ? (
				<p className="hint">These experiments share no architecture and index pair.</p>
			) : (
				<div className="table-scroll">
					<table className="scoreboard">
						<caption className="sr-only">Metric differences per architecture and index</caption>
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
											<DeltaCell metric={metric} delta={difference.metric_deltas[metric]} />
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
