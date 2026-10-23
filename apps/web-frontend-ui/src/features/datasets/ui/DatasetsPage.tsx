import { Link } from "@tanstack/react-router";
import { Plus, Sparkles, Upload } from "lucide-react";
import { useState } from "react";
import { Button } from "@/shared/ui/button";
import { DatasetCreateForm } from "./DatasetCreateForm";
import { DatasetImportForm } from "./DatasetImportForm";
import { DatasetList, type DatasetPanel } from "./DatasetList";
import { KnowledgeBaseDatasets } from "./KnowledgeBaseDatasets";

export function DatasetsPage() {
	const [openPanel, setOpenPanel] = useState<DatasetPanel | null>(null);
	const togglePanel = (panel: DatasetPanel) =>
		setOpenPanel((current) => (current === panel ? null : panel));

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="datasets-title">
				<h1 className="display" id="datasets-title">
					Datasets
				</h1>
				<p className="subhead">
					Questions with their expected answers, each written for one knowledge
					base. Run them in Experiments to compare architectures.
				</p>
			</section>
			<div className="run-actions">
				<Button asChild variant="primary">
					<Link to="/datasets/generate">
						<Sparkles size={14} aria-hidden="true" />
						Generate with an agent
					</Link>
				</Button>
				<Button
					type="button"
					variant="quiet"
					aria-expanded={openPanel === "import"}
					onClick={() => togglePanel("import")}
				>
					<Upload size={14} aria-hidden="true" />
					Import CSV or JSON
				</Button>
				<Button
					type="button"
					variant="quiet"
					aria-expanded={openPanel === "create"}
					onClick={() => togglePanel("create")}
				>
					<Plus size={14} aria-hidden="true" />
					New empty dataset
				</Button>
			</div>
			{openPanel === "import" && <DatasetImportForm />}
			{openPanel === "create" && <DatasetCreateForm />}
			<DatasetList onOpenPanel={setOpenPanel} />
			<KnowledgeBaseDatasets />
		</div>
	);
}
