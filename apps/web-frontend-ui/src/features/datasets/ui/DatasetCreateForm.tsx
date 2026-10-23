import { useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { type SyntheticEvent, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import { useCreateDataset } from "../api/dataset-mutations";
import { KnowledgeBaseSelect } from "./KnowledgeBaseSelect";

export const DATASET_NAME_MAXIMUM_LENGTH = 120;
export const DATASET_DESCRIPTION_MAXIMUM_LENGTH = 2000;

export function DatasetCreateForm() {
	const navigate = useNavigate();
	const createDataset = useCreateDataset();
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [knowledgeBaseId, setKnowledgeBaseId] = useState<string | null>(null);
	const isCreating = createDataset.isPending;
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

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
				knowledge_base_ids: knowledgeBaseId ? [knowledgeBaseId] : [],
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
				<Label htmlFor="dataset-create-name">Name</Label>
				<Input
					id="dataset-create-name"
					value={name}
					maxLength={DATASET_NAME_MAXIMUM_LENGTH}
					required
					onChange={(event) => setName(event.target.value)}
				/>
			</div>
			<div className="field">
				<Label htmlFor="dataset-create-description">Description</Label>
				<Textarea
					id="dataset-create-description"
					value={description}
					maxLength={DATASET_DESCRIPTION_MAXIMUM_LENGTH}
					onChange={(event) => setDescription(event.target.value)}
				/>
			</div>
			<fieldset className="field">
				<legend className="field-label">Knowledge base</legend>
				<KnowledgeBaseSelect
					id="dataset-create-knowledge-base"
					value={knowledgeBaseId}
					disabled={isCreating}
					onChange={setKnowledgeBaseId}
				/>
			</fieldset>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="run-actions">
				<Button
					type="submit"
					variant="primary"
					disabled={isCreating}
					aria-busy={isCreating || undefined}
				>
					<Plus size={14} aria-hidden="true" />
					{isCreating ? "Creating dataset" : "Create dataset"}
				</Button>
			</div>
		</form>
	);
}
