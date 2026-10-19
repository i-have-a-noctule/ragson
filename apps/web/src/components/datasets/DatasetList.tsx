import { Alert } from '@/components/shared/Alert';
import type { DatasetListState } from '@/hooks/useDatasets';
import type { DatasetSource } from '@/lib/datasets/schemas';
import { formatDateTime, formatInt } from '@/lib/format';

const SOURCE_LABELS: Record<DatasetSource, string> = {
	seed: 'Seed file',
	user: 'Created here',
};

interface DatasetListProps {
	state: DatasetListState;
	onOpen: (datasetId: string) => void;
	onRetry: () => void;
}

export function DatasetList({ state, onOpen, onRetry }: DatasetListProps) {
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
	if (state.datasets.length === 0) {
		return (
			<div className="history-empty">
				<p>No datasets yet. Create one or import a JSON file.</p>
			</div>
		);
	}
	return (
		<section className="block" aria-labelledby="dataset-list-title">
			<div className="block-head">
				<h2 className="block-title" id="dataset-list-title">
					Saved datasets
				</h2>
				<p className="hint">{state.datasets.length === 1 ? '1 dataset' : `${formatInt(state.datasets.length)} datasets`}, sorted by name.</p>
			</div>
			<div className="table-scroll">
				<table className="scoreboard history-table">
					<caption className="sr-only">Datasets with their knowledge bases, case counts and sources</caption>
					<thead>
						<tr>
							<th scope="col">Name</th>
							<th scope="col">Knowledge bases</th>
							<th scope="col">Cases</th>
							<th scope="col">Source</th>
							<th scope="col">Updated</th>
						</tr>
					</thead>
					<tbody>
						{state.datasets.map((dataset) => (
							<tr key={dataset.dataset_id}>
								<th scope="row" className="history-question">
									<button type="button" className="btn btn-link" onClick={() => onOpen(dataset.dataset_id)}>
										{dataset.name}
									</button>
									{dataset.description && <span className="hint">{dataset.description}</span>}
								</th>
								<td>
									{dataset.knowledge_base_ids.length ? (
										<span className="history-strategies">{dataset.knowledge_base_ids.join(', ')}</span>
									) : (
										<span className="muted">Not assigned</span>
									)}
								</td>
								<td>{formatInt(dataset.case_count)}</td>
								<td>
									<span className="tag">{SOURCE_LABELS[dataset.source]}</span>
								</td>
								<td className="history-when">{formatDateTime(dataset.updated_at)}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
}
