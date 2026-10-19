import { Alert } from '@/components/shared/Alert';
import { runStatusMarker } from '@/components/shared/StatusPill';
import { comparesIndexes, experimentRuns, runKeyOf, runTitle } from '@/lib/run/runs';
import type { RunView } from '@/lib/run/schemas';
import type { ExperimentRun, RunStatus } from '@/lib/schemas';
import { strategyInfo } from '@/lib/strategies';

const STATUS_LABELS: Record<RunStatus, string> = {
	pending: 'queued',
	running: 'running',
	done: 'done',
	failed: 'failed',
};

interface ProgressItemProps {
	view: RunView;
	run: ExperimentRun;
	onInspect: (runKey: string) => void;
}

function ProgressItem({ view, run, onInspect }: ProgressItemProps) {
	const label = `${runTitle(view, run.strategy, run.index_id)}, ${STATUS_LABELS[run.status]}`;
	const content = (
		<>
			{runStatusMarker(run.status)}
			<span>{strategyInfo(run.strategy).shortLabel}</span>
			{comparesIndexes(view) && <span className="progress-index">{run.index_id}</span>}
		</>
	);
	return (
		<li className="progress-item" data-status={run.status}>
			{run.status === 'pending' ? (
				<span className="progress-chip" aria-label={label}>
					{content}
				</span>
			) : (
				<button
					type="button"
					className="progress-chip"
					aria-label={`${label}, open pipeline`}
					onClick={() => onInspect(runKeyOf(run))}
				>
					{content}
				</button>
			)}
		</li>
	);
}

export function RunHeader({ view, onInspect }: { view: RunView; onInspect: (runKey: string) => void }) {
	return (
		<header className="run-head">
			<p className="eyebrow">Comparing answers to</p>
			<h2 className="run-question">{view.query}</h2>
			<p className="pipeline">{view.settingsLine}</p>
			<ol className="progress" aria-label="Runs in this experiment">
				{experimentRuns(view).map((run) => (
					<ProgressItem key={runKeyOf(run)} view={view} run={run} onInspect={onInspect} />
				))}
			</ol>
			{view.fatalError && <Alert>{view.fatalError}</Alert>}
		</header>
	);
}
