import { Alert } from '@/components/shared/Alert';
import { StatusPill } from '@/components/shared/StatusPill';
import type { ExperimentListState } from '@/hooks/useExperiments';
import { EXPERIMENT_STATUS_PILLS } from '@/lib/experiments/status';
import { formatDateTime, formatInt } from '@/lib/format';
import { strategyInfo } from '@/lib/strategies';

interface ExperimentListProps {
	state: ExperimentListState;
	onOpen: (experimentId: string) => void;
	onRetry: () => void;
}

export function ExperimentList({ state, onOpen, onRetry }: ExperimentListProps) {
	if (state.status === 'loading') return <span className="skeleton skeleton-node" />;
	if (state.status === 'failed') {
		return (
			<Alert>
				<span>{state.message}</span>
				<button type="button" className="btn btn-quiet" onClick={onRetry}>
					Try again
				</button>
			</Alert>
		);
	}
	if (state.experiments.length === 0) {
		return (
			<div className="history-empty">
				<p>No experiments yet. Create one to compare architectures on a dataset.</p>
			</div>
		);
	}
	return (
		<section className="block" aria-labelledby="experiment-list-title">
			<div className="block-head">
				<h2 className="block-title" id="experiment-list-title">
					Saved experiments
				</h2>
				<p className="hint">{formatInt(state.experiments.length)} most recent, newest first.</p>
			</div>
			<div className="table-scroll">
				<table className="scoreboard history-table">
					<caption className="sr-only">Experiments with their knowledge base, dataset, architectures and status</caption>
					<thead>
						<tr>
							<th scope="col">Name</th>
							<th scope="col">Knowledge base</th>
							<th scope="col">Dataset</th>
							<th scope="col">Architectures</th>
							<th scope="col">Status</th>
							<th scope="col">Created</th>
						</tr>
					</thead>
					<tbody>
						{state.experiments.map((experiment) => {
							const statusPill = EXPERIMENT_STATUS_PILLS[experiment.status];
							return (
								<tr key={experiment.experiment_id}>
									<th scope="row" className="history-question">
										<button type="button" className="btn btn-link" onClick={() => onOpen(experiment.experiment_id)}>
											{experiment.name}
										</button>
									</th>
									<td>{experiment.knowledge_base_id ?? <span className="muted">Not recorded</span>}</td>
									<td>{experiment.dataset_name ?? experiment.dataset_id}</td>
									<td>
										<span className="history-strategies">
											{experiment.strategies.map((strategy) => strategyInfo(strategy).shortLabel).join(', ')}
										</span>
									</td>
									<td>
										<StatusPill status={statusPill.status} label={statusPill.label} />
									</td>
									<td className="history-when">{formatDateTime(experiment.created_at)}</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</section>
	);
}
