import { useEffect, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { OptionCheckbox } from '@/components/shared/OptionCheckbox';
import { useDatasets } from '@/hooks/useDatasets';
import { assignDatasetKnowledgeBases, messageOf } from '@/lib/api';
import { withKnowledgeBaseAssignment } from '@/lib/datasets/cases';
import type { DatasetSummary } from '@/lib/datasets/schemas';
import { formatInt } from '@/lib/format';

interface KnowledgeBaseDatasetsProps {
	knowledgeBaseIds: string[];
	isVisible: boolean;
	onShowDatasets?: () => void;
}

export function KnowledgeBaseDatasets({ knowledgeBaseIds, isVisible, onShowDatasets }: KnowledgeBaseDatasetsProps) {
	const datasets = useDatasets();
	const { refresh } = datasets;
	const listedDatasets = datasets.state.status === 'ready' ? datasets.state.datasets : null;
	const [pendingDatasetIds, setPendingDatasetIds] = useState<ReadonlySet<string>>(new Set());
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	useEffect(() => {
		if (isVisible) void refresh();
	}, [isVisible, refresh]);

	const toggleAssignment = async (dataset: DatasetSummary, knowledgeBaseId: string, isAssigned: boolean) => {
		const nextKnowledgeBaseIds = withKnowledgeBaseAssignment(dataset.knowledge_base_ids, knowledgeBaseId, isAssigned);
		setPendingDatasetIds((pendingIds) => new Set(pendingIds).add(dataset.dataset_id));
		setFailureMessage(null);
		try {
			await assignDatasetKnowledgeBases(dataset.dataset_id, nextKnowledgeBaseIds);
			await refresh();
		} catch (error) {
			setFailureMessage(messageOf(error, 'Could not change the assignment.'));
		} finally {
			setPendingDatasetIds((pendingIds) => {
				const remainingIds = new Set(pendingIds);
				remainingIds.delete(dataset.dataset_id);
				return remainingIds;
			});
		}
	};

	return (
		<section className="block" aria-labelledby="knowledge-base-datasets-title">
			<div className="block-head">
				<h2 className="panel-title" id="knowledge-base-datasets-title">
					Datasets
				</h2>
				<p className="hint">Assign datasets to a knowledge base to run them in Experiments. Manage questions in Datasets.</p>
			</div>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="index-groups" aria-busy={datasets.state.status === 'loading'}>
				{datasets.state.status === 'loading' && <span className="skeleton skeleton-node" />}
				{datasets.state.status === 'failed' && (
					<Alert>
						<span>{datasets.state.message}</span>
						<button type="button" className="btn btn-quiet" onClick={() => void refresh()}>
							Try again
						</button>
					</Alert>
				)}
				{listedDatasets?.length === 0 && (
					<div className="history-empty">
						<p>No datasets yet.</p>
						{onShowDatasets && (
							<button type="button" className="btn btn-link" onClick={onShowDatasets}>
								Open Datasets
							</button>
						)}
					</div>
				)}
				{listedDatasets &&
					listedDatasets.length > 0 &&
					knowledgeBaseIds.map((knowledgeBaseId) => (
						<div key={knowledgeBaseId} className="block">
							<h3 className="block-title">{knowledgeBaseId}</h3>
							<div className="options options-inline">
								{listedDatasets.map((dataset) => (
									<OptionCheckbox
										key={dataset.dataset_id}
										isLight
										title={dataset.name}
										meta={`${formatInt(dataset.case_count)} cases`}
										checked={dataset.knowledge_base_ids.includes(knowledgeBaseId)}
										disabled={pendingDatasetIds.has(dataset.dataset_id)}
										onCheckedChange={(isAssigned) => void toggleAssignment(dataset, knowledgeBaseId, isAssigned)}
									/>
								))}
							</div>
						</div>
					))}
			</div>
		</section>
	);
}
