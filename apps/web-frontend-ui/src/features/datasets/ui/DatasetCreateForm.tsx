import { useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { type SyntheticEvent, useState } from "react";
import { useKnowledgeBases } from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { useCreateDataset } from "../api/dataset-mutations";
import { KnowledgeBasePicker } from "./KnowledgeBasePicker";

export const DATASET_NAME_MAXIMUM_LENGTH = 120;
export const DATASET_DESCRIPTION_MAXIMUM_LENGTH = 2000;

export function DatasetCreateForm() {
	const navigate = useNavigate();
	const knowledgeBaseIds =
		useKnowledgeBases().data?.map((knowledgeBase) => knowledgeBase.id) ?? null;
	const createDataset = useCreateDataset();
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [selectedKnowledgeBaseIds, setSelectedKnowledgeBaseIds] = useState<
		ReadonlySet<string>
	>(new Set());
	const isCreating = createDataset.isPending;
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const toggleKnowledgeBase = (
		knowledgeBaseId: string,
		isSelected: boolean,
	) => {
		const nextSelected = new Set(selectedKnowledgeBaseIds);
		if (isSelected) nextSelected.add(knowledgeBaseId);
		else nextSelected.delete(knowledgeBaseId);
		setSelectedKnowledgeBaseIds(nextSelected);
	};

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!name.trim()) {
			setFailureMessage("Name the dataset first.");
			return;
		}
		setFailureMessage(null);
		try {
			const dataset = await createDataset.mutateAsync({
				name: name.trim(),
				description: description.trim(),
				knowledge_base_ids: [...selectedKnowledgeBaseIds],
				cases: [],
			});
			await navigate({
				to: "/datasets/$datasetId",
				params: { datasetId: dataset.dataset_id },
			});
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not create the dataset."));
		}
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="dataset-create-title"
			onSubmit={(event) => void submit(event)}
		>
			<h2 className="panel-title" id="dataset-create-title">
				New dataset
			</h2>
			<div className="field">
				<label className="field-label" htmlFor="dataset-create-name">
					Name
				</label>
				<input
					id="dataset-create-name"
					className="field-input"
					value={name}
					maxLength={DATASET_NAME_MAXIMUM_LENGTH}
					required
					onChange={(event) => setName(event.target.value)}
				/>
			</div>
			<div className="field">
				<label className="field-label" htmlFor="dataset-create-description">
					Description
				</label>
				<textarea
					id="dataset-create-description"
					className="field-textarea"
					value={description}
					maxLength={DATASET_DESCRIPTION_MAXIMUM_LENGTH}
					onChange={(event) => setDescription(event.target.value)}
				/>
			</div>
			<fieldset className="field">
				<legend className="field-label">Knowledge bases</legend>
				<KnowledgeBasePicker
					knowledgeBaseIds={knowledgeBaseIds}
					selectedKnowledgeBaseIds={selectedKnowledgeBaseIds}
					disabled={isCreating}
					onToggle={toggleKnowledgeBase}
				/>
			</fieldset>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="run-actions">
				<button
					type="submit"
					className="btn btn-primary"
					disabled={isCreating}
					aria-busy={isCreating || undefined}
				>
					<Plus size={14} aria-hidden="true" />
					{isCreating ? "Creating dataset" : "Create dataset"}
				</button>
			</div>
		</form>
	);
}
