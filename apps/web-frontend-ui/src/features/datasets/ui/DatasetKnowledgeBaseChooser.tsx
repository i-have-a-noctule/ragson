import { Check } from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { useAssignDatasetKnowledgeBases } from "../api/dataset-mutations";
import { primaryKnowledgeBaseId } from "../model/dataset-knowledge-bases";
import type { DatasetSummary } from "../model/dataset-types";
import { KnowledgeBaseSelect } from "./KnowledgeBaseSelect";

interface DatasetKnowledgeBaseChooserProps {
	dataset: DatasetSummary;
	onCancel: () => void;
	onSaved: () => void;
}

/** The drawer behind a dataset row's picker, like a role's model on Models. */
export function DatasetKnowledgeBaseChooser({
	dataset,
	onCancel,
	onSaved,
}: DatasetKnowledgeBaseChooserProps) {
	const assignKnowledgeBases = useAssignDatasetKnowledgeBases();
	const current = primaryKnowledgeBaseId(dataset.knowledge_base_ids);
	const [chosen, setChosen] = useState<string | null>(current);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const linkedCount = dataset.knowledge_base_ids.length;
	const isUnchanged = chosen === current && linkedCount <= 1;

	const save = async () => {
		if (chosen === null) return;
		setFailureMessage(null);
		try {
			await assignKnowledgeBases.mutateAsync({
				datasetId: dataset.dataset_id,
				knowledgeBaseIds: [chosen],
			});
			onSaved();
		} catch (error) {
			setFailureMessage(
				messageOf(error, "The knowledge base could not be changed."),
			);
		}
	};

	return (
		<div className="store-chooser" aria-busy={assignKnowledgeBases.isPending}>
			<p className="panel-intro">
				Experiments run {dataset.name} on the knowledge base its questions are
				about. They can run only when that knowledge base has an index.
			</p>
			{linkedCount > 1 && (
				<p className="hint">
					This dataset is linked to {linkedCount} knowledge bases. Saving keeps
					only the one you choose.
				</p>
			)}
			<KnowledgeBaseSelect
				id="dataset-knowledge-base-choice"
				value={chosen}
				disabled={assignKnowledgeBases.isPending}
				onChange={setChosen}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="drawer-actions">
				<Button type="button" variant="quiet" onClick={onCancel}>
					Cancel
				</Button>
				<Button
					type="button"
					variant="primary"
					disabled={
						chosen === null || isUnchanged || assignKnowledgeBases.isPending
					}
					aria-busy={assignKnowledgeBases.isPending || undefined}
					onClick={() => void save()}
				>
					<Check size={14} aria-hidden="true" />
					Save
				</Button>
			</div>
		</div>
	);
}
