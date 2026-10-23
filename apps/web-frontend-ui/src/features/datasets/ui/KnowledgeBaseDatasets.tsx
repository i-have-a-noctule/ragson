import { Link } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { displayNameOf, useKnowledgeBases } from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { useDatasets } from "../api/dataset-queries";
import { datasetsForKnowledgeBase } from "../model/dataset-knowledge-bases";
import { DatasetSourceTag } from "./DatasetSourceTag";

export function KnowledgeBaseDatasets() {
	const knowledgeBaseQuery = useKnowledgeBases();
	const knowledgeBases = knowledgeBaseQuery.data ?? [];
	const datasets = useDatasets();
	const listedDatasets = datasets.data ?? null;
	const isLoading = datasets.isPending || knowledgeBaseQuery.isPending;

	return (
		<section className="block" aria-labelledby="knowledge-base-datasets-title">
			<div className="block-head">
				<h2 className="panel-title" id="knowledge-base-datasets-title">
					By knowledge base
				</h2>
				<p className="hint">The datasets written for each knowledge base.</p>
			</div>
			<div className="index-groups" aria-busy={isLoading}>
				{isLoading && <span className="skeleton skeleton-node" />}
				{knowledgeBaseQuery.isError && (
					<Alert>
						<span>
							{messageOf(
								knowledgeBaseQuery.error,
								"Could not load knowledge bases.",
							)}
						</span>
						<Button
							type="button"
							variant="quiet"
							onClick={() => void knowledgeBaseQuery.refetch()}
						>
							Try again
						</Button>
					</Alert>
				)}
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
					knowledgeBases.map((knowledgeBase) => {
						const assigned = datasetsForKnowledgeBase(
							listedDatasets,
							knowledgeBase.id,
						);
						return (
							<div key={knowledgeBase.id} className="block">
								<h3 className="block-title">{displayNameOf(knowledgeBase)}</h3>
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
										<Link
											to="/datasets/generate"
											search={{ knowledgeBaseId: knowledgeBase.id }}
										>
											<Sparkles size={14} aria-hidden="true" />
											Generate a dataset
										</Link>
									</Button>
								</div>
							</div>
						);
					})}
			</div>
		</section>
	);
}
