import type { LucideIcon } from "lucide-react";
import { type SyntheticEvent, useId, useState } from "react";
import { Alert } from "@/shared/ui/Alert";
import { formatSourcePaths, parseSourcePaths } from "../model/dataset-cases";
import type {
	DatasetCase,
	DatasetCaseDraft,
	DatasetMutationOutcome,
} from "../model/dataset-types";

const CATEGORY_MAXIMUM_LENGTH = 80;

interface DatasetCaseFormProps {
	initialCase?: DatasetCase;
	submitLabel: string;
	SubmitIcon: LucideIcon;
	onSubmit: (draft: DatasetCaseDraft) => Promise<DatasetMutationOutcome>;
	onCancel?: () => void;
}

export function DatasetCaseForm({
	initialCase,
	submitLabel,
	SubmitIcon,
	onSubmit,
	onCancel,
}: DatasetCaseFormProps) {
	const fieldId = useId();
	const [question, setQuestion] = useState(initialCase?.question ?? "");
	const [expectedAnswer, setExpectedAnswer] = useState(
		initialCase?.expected_answer ?? "",
	);
	const [category, setCategory] = useState(initialCase?.category ?? "");
	const [sourcePaths, setSourcePaths] = useState(
		formatSourcePaths(initialCase?.expected_source_paths ?? []),
	);
	const [isSaving, setIsSaving] = useState(false);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const isEditing = initialCase !== undefined;

	const clearFields = () => {
		setQuestion("");
		setExpectedAnswer("");
		setCategory("");
		setSourcePaths("");
	};

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		const hasRequiredFields = Boolean(question.trim() && expectedAnswer.trim());
		if (!hasRequiredFields) {
			setFailureMessage("Write the question and its expected answer.");
			return;
		}
		setIsSaving(true);
		setFailureMessage(null);
		const outcome = await onSubmit({
			question: question.trim(),
			expected_answer: expectedAnswer.trim(),
			category: category.trim() || null,
			expected_source_paths: parseSourcePaths(sourcePaths),
		});
		setIsSaving(false);
		if (!outcome.ok) {
			setFailureMessage(outcome.message);
			return;
		}
		if (isEditing) onCancel?.();
		else clearFields();
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-label={submitLabel}
			onSubmit={(event) => void submit(event)}
		>
			<div className="field">
				<label className="field-label" htmlFor={`${fieldId}-question`}>
					Question
				</label>
				<textarea
					id={`${fieldId}-question`}
					className="field-textarea"
					value={question}
					required
					onChange={(event) => setQuestion(event.target.value)}
				/>
			</div>
			<div className="field">
				<label className="field-label" htmlFor={`${fieldId}-answer`}>
					Expected answer
				</label>
				<textarea
					id={`${fieldId}-answer`}
					className="field-textarea"
					value={expectedAnswer}
					required
					onChange={(event) => setExpectedAnswer(event.target.value)}
				/>
			</div>
			<div className="field">
				<label className="field-label" htmlFor={`${fieldId}-category`}>
					Category
				</label>
				<input
					id={`${fieldId}-category`}
					className="field-input"
					value={category}
					maxLength={CATEGORY_MAXIMUM_LENGTH}
					placeholder="Optional, for example policies"
					onChange={(event) => setCategory(event.target.value)}
				/>
			</div>
			<div className="field">
				<label className="field-label" htmlFor={`${fieldId}-sources`}>
					Expected source paths
				</label>
				<textarea
					id={`${fieldId}-sources`}
					className="field-textarea"
					value={sourcePaths}
					placeholder="One path per line"
					aria-describedby={`${fieldId}-sources-hint`}
					onChange={(event) => setSourcePaths(event.target.value)}
				/>
				<p className="hint" id={`${fieldId}-sources-hint`}>
					Optional. Paths are relative to the knowledge base folder.
				</p>
			</div>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="run-actions">
				<button
					type="submit"
					className="btn btn-primary"
					disabled={isSaving}
					aria-busy={isSaving || undefined}
				>
					<SubmitIcon size={14} aria-hidden="true" />
					{submitLabel}
				</button>
				{onCancel && (
					<button
						type="button"
						className="btn btn-quiet"
						disabled={isSaving}
						onClick={onCancel}
					>
						Cancel
					</button>
				)}
			</div>
		</form>
	);
}
