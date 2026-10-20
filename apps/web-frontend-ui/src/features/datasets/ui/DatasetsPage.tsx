import { DatasetCreateForm } from "./DatasetCreateForm";
import { DatasetImportButton } from "./DatasetImportButton";
import { DatasetList } from "./DatasetList";

export function DatasetsPage() {
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="datasets-title">
				<h1 className="display" id="datasets-title">
					Datasets
				</h1>
				<p className="subhead">
					Questions with their expected answers. Assign a dataset to knowledge
					bases, then run it in Experiments.
				</p>
			</section>
			<DatasetList />
			<DatasetImportButton />
			<DatasetCreateForm />
		</div>
	);
}
