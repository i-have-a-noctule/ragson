import { type SyntheticEvent, useId, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	AlignLeftIcon,
	CheckIcon,
	LanguagesIcon,
	TagIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { useUpdateKnowledgeBaseDetails } from "../api/knowledge-base-mutations";
import {
	detailsFromDraft,
	KNOWLEDGE_BASE_DESCRIPTION_MAXIMUM_LENGTH,
	KNOWLEDGE_BASE_NAME_MAXIMUM_LENGTH,
} from "../model/knowledge-base-details";
import type { KnowledgeBaseInfo } from "../model/knowledge-base-types";
import { detailsReadiness } from "../model/step-readiness";
import { TEXT_LANGUAGE_OPTIONS, textLanguageOf } from "../model/text-language";
import { ReadinessHint } from "./ReadinessHint";

interface KnowledgeBaseDetailsFormProps {
	knowledgeBase: KnowledgeBaseInfo;
}

/** The Details tab form: always open, Save turns on once a field changes. */
export function KnowledgeBaseDetailsForm({
	knowledgeBase,
}: KnowledgeBaseDetailsFormProps) {
	const updateDetails = useUpdateKnowledgeBaseDetails();
	const [name, setName] = useState(knowledgeBase.name ?? knowledgeBase.id);
	const [description, setDescription] = useState(
		knowledgeBase.description ?? "",
	);
	const [textLanguage, setTextLanguage] = useState(knowledgeBase.text_language);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const [savedMessage, setSavedMessage] = useState<string | null>(null);
	const fieldId = `knowledge-base-details-${knowledgeBase.id}`;
	const isSaving = updateDetails.isPending;
	const readiness = detailsReadiness(name);
	const readinessHintId = useId();
	const isBlocked = !isSaving && !readiness.ready;
	const hasChanges =
		name.trim() !== (knowledgeBase.name ?? knowledgeBase.id) ||
		description.trim() !== (knowledgeBase.description ?? "") ||
		textLanguage !== knowledgeBase.text_language;

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		const details = detailsFromDraft(name, description, textLanguage);
		if (!details) return;
		setFailureMessage(null);
		setSavedMessage(null);
		try {
			await updateDetails.mutateAsync({
				knowledgeBaseId: knowledgeBase.id,
				details,
			});
			setSavedMessage(`Saved the details of ${details.name}.`);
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
			<h3 className="sr-only" id={`${fieldId}-title`}>
				Details of {knowledgeBase.id}
			</h3>
			<div className="field">
				<Label htmlFor={`${fieldId}-name`} icon={TagIcon}>
					Knowledge base name
				</Label>
				<Input
					id={`${fieldId}-name`}
					value={name}
					maxLength={KNOWLEDGE_BASE_NAME_MAXIMUM_LENGTH}
					required
					aria-describedby={`${fieldId}-id-hint`}
					onChange={(event) => setName(event.target.value)}
				/>
				<p className="hint" id={`${fieldId}-id-hint`}>
					Shows on Knowledge bases and in every knowledge base picker. The id{" "}
					<code className="index-chip">{knowledgeBase.id}</code> stays the same,
					so test sets and experiments keep pointing here.
				</p>
			</div>
			<div className="field">
				<Label htmlFor={`${fieldId}-description`} icon={AlignLeftIcon}>
					Knowledge base description
				</Label>
				<Textarea
					id={`${fieldId}-description`}
					value={description}
					maxLength={KNOWLEDGE_BASE_DESCRIPTION_MAXIMUM_LENGTH}
					onChange={(event) => setDescription(event.target.value)}
				/>
			</div>
			<div className="field">
				<Label htmlFor={`${fieldId}-language`} icon={LanguagesIcon}>
					Text language
				</Label>
				<Select
					value={textLanguage}
					onValueChange={(value) => {
						const chosenLanguage = textLanguageOf(value);
						if (chosenLanguage) setTextLanguage(chosenLanguage);
					}}
				>
					<SelectTrigger
						id={`${fieldId}-language`}
						aria-describedby={`${fieldId}-language-hint`}
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{TEXT_LANGUAGE_OPTIONS.map((option) => (
							<SelectItem key={option.value} value={option.value}>
								{option.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<p className="hint" id={`${fieldId}-language-hint`}>
					BM25 drops the common words of this language, so keyword search
					matches on the words that carry meaning.
				</p>
			</div>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="run-actions">
				<p className="form-note" role="status">
					{savedMessage}
				</p>
				{isBlocked && (
					<ReadinessHint id={readinessHintId} readiness={readiness} />
				)}
				<Button
					type="submit"
					variant="primary"
					disabled={isSaving || !readiness.ready || !hasChanges}
					aria-busy={isSaving || undefined}
					aria-describedby={isBlocked ? readinessHintId : undefined}
				>
					<CheckIcon size={14} aria-hidden="true" />
					{isSaving ? "Saving details" : "Save details"}
				</Button>
			</div>
		</form>
	);
}
