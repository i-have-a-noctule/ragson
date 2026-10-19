import { useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { CaseVerdictTable } from '@/components/shared/CaseVerdictTable';
import { ProvenanceList } from '@/components/shared/ProvenanceList';
import { ScorecardTable } from '@/components/shared/ScorecardTable';
import { StatusPill } from '@/components/shared/StatusPill';
import { useDatasets } from '@/hooks/useDatasets';
import { useExperiment } from '@/hooks/useExperiment';
import { useExperiments } from '@/hooks/useExperiments';
import type { Experiment, ExperimentSummary } from '@/lib/experiments/schemas';
import { EXPERIMENT_STATUS_PILLS, experimentProgress, isExperimentActive } from '@/lib/experiments/status';
import { formatDateTime, formatInt } from '@/lib/format';

const COMPLETED_STATUS = 'completed';
const FAILED_STATUS = 'failed';

interface ExperimentDetailProps {
	experimentId: string;
	onCompare: (baselineExperimentId: string) => void;
}

const isComparable = (candidate: ExperimentSummary, experiment: Experiment) =>
	candidate.experiment_id !== experiment.experiment_id &&
	candidate.status === COMPLETED_STATUS &&
	candidate.knowledge_base_id === experiment.knowledge_base_id;

function CompareBlock({ experiment, candidates, onCompare }: { experiment: Experiment; candidates: ExperimentSummary[]; onCompare: (baselineExperimentId: string) => void }) {
	const comparableExperiments = candidates.filter((candidate) => isComparable(candidate, experiment));
	const [chosenBaselineId, setChosenBaselineId] = useState<string | null>(null);
	const baselineExperimentId = chosenBaselineId ?? comparableExperiments[0]?.experiment_id ?? null;
	return (
		<section className="block" aria-labelledby="experiment-compare-title">
			<div className="block-head">
				<h3 className="block-title" id="experiment-compare-title">
					Compare
				</h3>
				{comparableExperiments.length === 0 && (
					<p className="hint">Run another experiment on this knowledge base to compare.</p>
				)}
			</div>
			{comparableExperiments.length > 0 && (
				<div className="run-actions">
					<label className="sr-only" htmlFor="experiment-compare-baseline">
						Experiment to compare against
					</label>
					<select
						id="experiment-compare-baseline"
						className="select-input"
						value={baselineExperimentId ?? ''}
						onChange={(event) => setChosenBaselineId(event.target.value)}
					>
						{comparableExperiments.map((candidate) => (
							<option key={candidate.experiment_id} value={candidate.experiment_id}>
								{candidate.name} · {formatDateTime(candidate.created_at)}
							</option>
						))}
					</select>
					<button
						type="button"
						className="btn btn-quiet"
						disabled={baselineExperimentId === null}
						onClick={() => baselineExperimentId && onCompare(baselineExperimentId)}
					>
						Compare
					</button>
				</div>
			)}
		</section>
	);
}

export function ExperimentDetail({ experimentId, onCompare }: ExperimentDetailProps) {
	const experimentState = useExperiment(experimentId);
	const experiments = useExperiments();
	const datasets = useDatasets();

	if (experimentState.state.status === 'loading') return <span className="skeleton skeleton-node" />;
	if (experimentState.state.status === 'failed') {
		return (
			<Alert>
				<span>{experimentState.state.message}</span>
				<button type="button" className="btn btn-quiet" onClick={() => void experimentState.reload()}>
					Try again
				</button>
			</Alert>
		);
	}
	const { experiment } = experimentState.state;
	const isDatasetDeleted =
		datasets.state.status === 'ready' &&
		!datasets.state.datasets.some((dataset) => dataset.dataset_id === experiment.dataset_id);
	const isActive = isExperimentActive(experiment.status);
	const progress = experimentProgress(experiment);
	const statusPill = EXPERIMENT_STATUS_PILLS[experiment.status];
	const hasCategories = experiment.cases.some((caseResult) => caseResult.category !== null);
	const judgeNote = experiment.correctness_judge_configured
		? 'Correctness comes from Jev comparing each answer with its expected answer.'
		: 'Correctness is empty because no correctness judge was configured.';
	const candidates = experiments.state.status === 'ready' ? experiments.state.experiments : [];

	return (
		<>
			<section className="block" aria-labelledby="experiment-detail-title">
				<div className="block-head">
					<h2 className="block-title" id="experiment-detail-title">
						{experiment.name} <StatusPill status={statusPill.status} label={statusPill.label} />
					</h2>
					<p className="hint">
						{experiment.knowledge_base_id} · {experiment.dataset_name}
						{isDatasetDeleted ? ' (deleted)' : ''} · {formatInt(experiment.cases.length)} questions ·{' '}
						{formatDateTime(experiment.created_at)}
					</p>
					<ProvenanceList providers={experiment.providers_used} />
				</div>
				{isActive && (
					<div className="field" aria-live="polite">
						<p className="hint">
							{formatInt(progress.finishedRuns)} of {formatInt(progress.totalRuns)} runs finished
						</p>
						<progress value={progress.finishedRuns} max={progress.totalRuns} aria-label="Runs finished" />
					</div>
				)}
				{experiment.status === FAILED_STATUS && (
					<Alert>This experiment failed. Check the backend logs for the failing runs.</Alert>
				)}
			</section>
			{experiment.status === COMPLETED_STATUS && (
				<section className="block" aria-labelledby="experiment-scorecards-title">
					<div className="block-head">
						<h3 className="block-title" id="experiment-scorecards-title">
							Scorecards
						</h3>
						<p className="hint">{judgeNote} Hover a value for its 95% confidence interval.</p>
					</div>
					<ScorecardTable scorecards={experiment.scorecards} baselineStrategy={experiment.baseline_strategy} />
				</section>
			)}
			{!isActive && (
				<section className="block" aria-labelledby="experiment-cases-title">
					<div className="block-head">
						<h3 className="block-title" id="experiment-cases-title">
							Every question
						</h3>
					</div>
					<CaseVerdictTable
						strategies={experiment.strategies}
						indexIds={experiment.index_ids}
						rows={experiment.cases}
						groupByCategory={hasCategories}
					/>
				</section>
			)}
			{experiment.status === COMPLETED_STATUS && (
				<CompareBlock experiment={experiment} candidates={candidates} onCompare={onCompare} />
			)}
		</>
	);
}
