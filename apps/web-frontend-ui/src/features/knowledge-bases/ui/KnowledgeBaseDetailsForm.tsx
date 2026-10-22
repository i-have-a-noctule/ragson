import { Check } from "lucide-react";
import { type SyntheticEvent, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { useUpdateKnowledgeBaseDetails } from "../api/knowledge-base-mutations";
import {
	detailsFromDraft,
	KNOWLEDGE_BASE_DESCRIPTION_MAXIMUM_LENGTH,
	KNOWLEDGE_BASE_NAME_MAXIMUM_LENGTH,
} from "../model/knowledge-base-details";
import type { KnowledgeBaseInfo } from "../model/knowledge-base-types";

interface KnowledgeBaseDetailsFormProps {
	knowledgeBase: KnowledgeBaseInfo;
	onCancel: () => void;
	onSaved: (message: string) => void;
}

export function KnowledgeBaseDetailsForm({
	knowledgeBase,
	onCancel,
	onSaved,
}: KnowledgeBaseDetailsFormProps) {
	const updateDetails = useUpdateKnowledgeBaseDetails();
	const [name, setName] = useState(knowledgeBase.name ?? knowledgeBase.id);
	const [description, setDescription] = useState(
		knowledgeBase.description ?? "",
	);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const fieldId = `knowledge-base-details-${knowledgeBase.id}`;
	const isSaving = updateDetails.isPending;

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		const details = detailsFromDraft(name, description);
		if (!details) {
			setFailureMessage("Name the knowledge base first.");
			return;
		}
		setFailureMessage(null);
		try {
			await updateDetails.mutateAsync({
				knowledgeBaseId: knowledgeBase.id,
				details,
			});
			onSaved(`Saved the details of ${details.name}.`);
		} catch (error) {
			setFailureMessage(messageOf(error, "The details could not be saved."));
		}
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby={`${fieldId}-title`}
			onSubmit={(event) => void submit(event)}
		>
			<h3 className="block-title" id={`${fieldId}-title`}>
				Edit details
			</h3>
			<div className="field">
				<label className="field-label" htmlFor={`${fieldId}-name`}>
					Name
				</label>
				<input
					id={`${fieldId}-name`}
					className="field-input"
					value={name}
					maxLength={KNOWLEDGE_BASE_NAME_MAXIMUM_LENGTH}
					required
					aria-describedby={`${fieldId}-id-hint`}
					onChange={(event) => setName(event.target.value)}
				/>
				<p className="hint" id={`${fieldId}-id-hint`}>
					The id <code className="index-chip">{knowledgeBase.id}</code> stays
					the same, so datasets and experiments keep pointing here.
				</p>
			</div>
			<div className="field">
				<label className="field-label" htmlFor={`${fieldId}-description`}>
					Description
				</label>
				<textarea
					id={`${fieldId}-description`}
					className="field-textarea"
					value={description}
					maxLength={KNOWLEDGE_BASE_DESCRIPTION_MAXIMUM_LENGTH}
					onChange={(event) => setDescription(event.target.value)}
				/>
			</div>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="run-actions">
				<button type="button" className="btn btn-link" onClick={onCancel}>
					Cancel
				</button>
				<button
					type="submit"
					className="btn btn-primary"
					disabled={isSaving}
					aria-busy={isSaving || undefined}
				>
					<Check size={14} aria-hidden="true" />
					{isSaving ? "Saving details" : "Save details"}
				</button>
			</div>
		</form>
	);
}
