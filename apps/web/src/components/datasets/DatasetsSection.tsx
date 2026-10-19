import { useState } from 'react';
import type { KnowledgeBasesState } from '@/hooks/schemas';
import { useDatasets } from '@/hooks/useDatasets';
import { DatasetCreateForm } from './DatasetCreateForm';
import { DatasetEditor } from './DatasetEditor';
import { DatasetImportButton } from './DatasetImportButton';
import { DatasetList } from './DatasetList';

interface DatasetsSectionProps {
	knowledgeBases: KnowledgeBasesState;
}

export function DatasetsSection({ knowledgeBases }: DatasetsSectionProps) {
	const [openDatasetId, setOpenDatasetId] = useState<string | null>(null);
	const datasets = useDatasets();
	const knowledgeBaseIds =
		knowledgeBases.status === 'ready' ? knowledgeBases.knowledgeBases.map((knowledgeBase) => knowledgeBase.id) : null;

	const closeEditor = () => {
		setOpenDatasetId(null);
		void datasets.refresh();
	};

	if (openDatasetId) {
		return <DatasetEditor datasetId={openDatasetId} knowledgeBaseIds={knowledgeBaseIds} onClose={closeEditor} />;
	}
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="datasets-title">
				<h1 className="display" id="datasets-title">
					Datasets
				</h1>
				<p className="subhead">
					Questions with their expected answers. Assign a dataset to knowledge bases, then run it in Experiments.
				</p>
			</section>
			<DatasetList state={datasets.state} onOpen={setOpenDatasetId} onRetry={() => void datasets.refresh()} />
			<DatasetImportButton onImported={(dataset) => setOpenDatasetId(dataset.dataset_id)} />
			<DatasetCreateForm knowledgeBaseIds={knowledgeBaseIds} onCreated={(dataset) => setOpenDatasetId(dataset.dataset_id)} />
		</div>
	);
}
