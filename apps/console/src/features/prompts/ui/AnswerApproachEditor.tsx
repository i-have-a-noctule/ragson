import { type SyntheticEvent, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { CheckIcon, XIcon } from "@/shared/ui/icons";
import { useCreatePrompt, useUpdatePrompt } from "../api/prompt-mutations";
import {
	EMPTY_PROMPT_FORM,
	formValuesOf,
	isFormChanged,
	type PromptFormErrors,
	type PromptFormValues,
	readPromptForm,
} from "../model/prompt-form";
import type { PromptEntry } from "../model/prompt-types";
import { AnswerApproachFields } from "./AnswerApproachFields";

interface AnswerApproachEditorProps {
	/** Null writes a new approach. */
	approach: PromptEntry | null;
	onEditedChange: (isEdited: boolean) => void;
	onCancel: () => void;
	onSaved: (approach: PromptEntry) => void;
}

/** The editor view of the approaches drawer. */
export function AnswerApproachEditor({
	approach,
	onEditedChange,
	onCancel,
	onSaved,
}: AnswerApproachEditorProps) {
	const initial = approach ? formValuesOf(approach) : EMPTY_PROMPT_FORM;
	const create = useCreatePrompt();
	const update = useUpdatePrompt(approach?.prompt_id ?? "");
	const [values, setValues] = useState(initial);
	const [errors, setErrors] = useState<PromptFormErrors>({});
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const isSaving = create.isPending || update.isPending;
	const change = (next: PromptFormValues) => {
		setValues(next);
		onEditedChange(isFormChanged(initial, next));
	};

	const save = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		setFailureMessage(null);
		const read = readPromptForm(values);
		setErrors(read.ok ? {} : read.errors);
		if (!read.ok) return;
		try {
			const saved = await (approach ? update : create).mutateAsync(read.write);
			onSaved(saved);
		} catch (error) {
			setFailureMessage(messageOf(error, "The approach could not be saved."));
		}
	};

	return (
		<form
			className="drawer-form"
			aria-label={approach ? `Edit ${approach.name}` : "New approach"}
			noValidate
			onSubmit={(event) => void save(event)}
		>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<AnswerApproachFields values={values} errors={errors} onChange={change} />
			<div className="drawer-actions">
				<Button type="button" variant="quiet" onClick={onCancel}>
					<XIcon size={14} aria-hidden="true" />
					Cancel
				</Button>
				<Button
					type="submit"
					variant="primary"
					disabled={isSaving}
					aria-busy={isSaving || undefined}
				>
					<CheckIcon size={14} aria-hidden="true" />
					Save approach
				</Button>
			</div>
		</form>
	);
}
