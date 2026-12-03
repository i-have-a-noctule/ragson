import { Database, List, Plus, Sparkles } from "lucide-react";
import { useState } from "react";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import { PanelGrid } from "@/shared/ui/Panel";
import { StatTile } from "@/shared/ui/StatTile";
import { useDatasets } from "../api/dataset-queries";
import { datasetStats } from "../model/dataset-stats";
import {
	DEFAULT_NEW_DATASET_METHOD,
	type NewDatasetRequest,
} from "../model/new-dataset";
import { DatasetLanes } from "./DatasetLanes";
import { NewDatasetDrawer } from "./NewDatasetDrawer";

function DatasetStatTiles() {
	const datasets = useDatasets();
	if (!datasets.data || datasets.data.length === 0) return null;
	const stats = datasetStats(datasets.data);
	return (
		<PanelGrid>
			<StatTile icon={Database} label="Datasets" value={stats.total} />
			<StatTile icon={List} label="Cases" value={formatInt(stats.cases)} />
			<StatTile icon={Sparkles} label="Generated" value={stats.generated} />
		</PanelGrid>
	);
}

export function DatasetsPage() {
	const [request, setRequest] = useState<NewDatasetRequest | null>(null);

	return (
		<div className="workspace-section">
			<PageHeader
				icon={Database}
				title="Datasets"
				titleId="datasets-title"
				description="Questions with their expected answers, grouped by the knowledge base they are about. Run them in Experiments to compare architectures."
				actions={
					<Button
						type="button"
						variant="primary"
						onClick={() =>
							setRequest({
								knowledgeBaseId: null,
								method: DEFAULT_NEW_DATASET_METHOD,
							})
						}
					>
						<Plus size={14} aria-hidden="true" />
						New dataset
					</Button>
				}
			/>
			<DatasetStatTiles />
			<DatasetLanes onNewDataset={setRequest} />
			<NewDatasetDrawer request={request} onClose={() => setRequest(null)} />
		</div>
	);
}
