import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useKnowledgeBases } from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { OptionCheckbox } from "@/shared/ui/OptionCheckbox";
import { useAssignDatasetKnowledgeBases } from "../api/dataset-mutations";
import { useDatasets } from "../api/dataset-queries";
import { withKnowledgeBaseAssignment } from "../model/dataset-cases";
import type { DatasetSummary } from "../model/dataset-types";

export function KnowledgeBaseDatasets() {
	const knowledgeBaseIds =
		useKnowledgeBases().data?.map((knowledgeBase) => knowledgeBase.id) ?? [];
	const datasets = useDatasets();
	const assignKnowledgeBases = useAssignDatasetKnowledgeBases();
	const listedDatasets = datasets.data ?? null;
	const [pendingDatasetIds, setPendingDatasetIds] = useState<
		ReadonlySet<string>
	>(new Set());
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const toggleAssignment = async (
		dataset: DatasetSummary,
		knowledgeBaseId: string,
		isAssigned: boolean,
	) => {
		const nextKnowledgeBaseIds = withKnowledgeBaseAssignment(
			dataset.knowledge_base_ids,
			knowledgeBaseId,
			isAssigned,
		);
		setPendingDatasetIds((pendingIds) =>
			new Set(pendingIds).add(dataset.dataset_id),
		);
		setFailureMessage(null);
		try {
			await assignKnowledgeBases.mutateAsync({
				datasetId: dataset.dataset_id,
				knowledgeBaseIds: nextKnowledgeBaseIds,
			});
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not change the assignment."));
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
				<p className="hint">
					Assign datasets to a knowledge base to run them in Experiments. Manage
					questions in Datasets.
				</p>
			</div>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="index-groups" aria-busy={datasets.isPending}>
				{datasets.isPending && <span className="skeleton skeleton-node" />}
				{datasets.isError && (
					<Alert>
						<span>{messageOf(datasets.error, "Could not load datasets.")}</span>
						<button
							type="button"
							className="btn btn-quiet"
							onClick={() => void datasets.refetch()}
						>
							Try again
						</button>
					</Alert>
				)}
				{listedDatasets?.length === 0 && (
					<div className="history-empty">
						<p>No datasets yet.</p>
						<Link className="btn btn-link" to="/datasets">
							Open Datasets
						</Link>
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
										checked={dataset.knowledge_base_ids.includes(
											knowledgeBaseId,
										)}
										disabled={pendingDatasetIds.has(dataset.dataset_id)}
										onCheckedChange={(isAssigned) =>
											void toggleAssignment(
												dataset,
												knowledgeBaseId,
												isAssigned,
											)
										}
									/>
								))}
							</div>
						</div>
					))}
			</div>
		</section>
	);
}
