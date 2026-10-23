import { Link } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { useKnowledgeBases } from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { useDatasets } from "../api/dataset-queries";
import { datasetsForKnowledgeBase } from "../model/dataset-knowledge-bases";
import { DatasetSourceTag } from "./DatasetSourceTag";

export function KnowledgeBaseDatasets() {
	const knowledgeBaseIds =
		useKnowledgeBases().data?.map((knowledgeBase) => knowledgeBase.id) ?? [];
	const datasets = useDatasets();
	const listedDatasets = datasets.data ?? null;

	return (
		<section className="block" aria-labelledby="knowledge-base-datasets-title">
			<div className="block-head">
				<h2 className="panel-title" id="knowledge-base-datasets-title">
					Datasets
				</h2>
				<p className="hint">
					The datasets written for each knowledge base. Edit them in Datasets
					and run them in Experiments.
				</p>
			</div>
			<div className="index-groups" aria-busy={datasets.isPending}>
				{datasets.isPending && <span className="skeleton skeleton-node" />}
				{datasets.isError && (
					<Alert>
						<span>{messageOf(datasets.error, "Could not load datasets.")}</span>
						<Button
							type="button"
							variant="quiet"
							onClick={() => void datasets.refetch()}
						>
							Try again
						</Button>
					</Alert>
				)}
				{listedDatasets &&
					knowledgeBaseIds.map((knowledgeBaseId) => {
						const assigned = datasetsForKnowledgeBase(
							listedDatasets,
							knowledgeBaseId,
						);
						return (
							<div key={knowledgeBaseId} className="block">
								<h3 className="block-title">{knowledgeBaseId}</h3>
								{assigned.length === 0 ? (
									<p className="hint">No dataset yet.</p>
								) : (
									<ul className="dataset-links">
										{assigned.map((dataset) => (
											<li key={dataset.dataset_id} className="dataset-link">
												<Button asChild variant="link">
													<Link
														to="/datasets/$datasetId"
														params={{ datasetId: dataset.dataset_id }}
													>
														{dataset.name}
													</Link>
												</Button>
												<span className="hint">
													{formatInt(dataset.case_count)} cases
												</span>
												<DatasetSourceTag source={dataset.source} />
											</li>
										))}
									</ul>
								)}
								<div className="run-actions">
									<Button asChild variant="quiet">
										<Link to="/datasets/generate" search={{ knowledgeBaseId }}>
											<Sparkles size={14} aria-hidden="true" />
											Generate a dataset
										</Link>
									</Button>
								</div>
							</div>
						);
					})}
			</div>
			<div className="run-actions">
				<Button asChild variant="link">
					<Link to="/datasets">Open Datasets</Link>
				</Button>
			</div>
		</section>
	);
}
