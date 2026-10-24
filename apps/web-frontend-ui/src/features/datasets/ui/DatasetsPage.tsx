import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/ui/button";
import {
	DEFAULT_NEW_DATASET_METHOD,
	type NewDatasetRequest,
} from "../model/new-dataset";
import { DatasetLanes } from "./DatasetLanes";
import { NewDatasetDrawer } from "./NewDatasetDrawer";

export function DatasetsPage() {
	const [request, setRequest] = useState<NewDatasetRequest | null>(null);

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="datasets-title">
				<div className="inspector-head">
					<h1 className="display" id="datasets-title">
						Datasets
					</h1>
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
				</div>
				<p className="subhead">
					Questions with their expected answers, grouped by the knowledge base
					they are about. Run them in Experiments to compare architectures.
				</p>
			</section>
			<DatasetLanes onNewDataset={setRequest} />
			<NewDatasetDrawer request={request} onClose={() => setRequest(null)} />
		</div>
	);
}
