import { type SyntheticEvent, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { useStartDraft } from "../api/knowledge-base-draft-mutations";
import {
	isValidKnowledgeBaseId,
	knowledgeBaseIdFromName,
} from "../model/knowledge-base-slug";
import type { KnowledgeBaseInfo } from "../model/knowledge-base-types";
import { checkUploadSelection } from "../model/upload-limits";
import { DocumentDropZone } from "./DocumentDropZone";

const NAME_MAXIMUM_LENGTH = 120;

function newIdProblem(
	knowledgeBaseId: string,
	knownIds: readonly string[],
): string | null {
	if (!isValidKnowledgeBaseId(knowledgeBaseId))
		return "Use a name with at least one letter or digit.";
	if (knownIds.includes(knowledgeBaseId))
		return `A knowledge base with the id ${knowledgeBaseId} already exists.`;
	return null;
}

interface KnowledgeBaseUploadFormProps {
	addingTo: KnowledgeBaseInfo | null;
	knownIds: readonly string[];
	onStarted: (knowledgeBaseId: string) => Promise<void>;
}

export function KnowledgeBaseUploadForm({
	addingTo,
	knownIds,
	onStarted,
}: KnowledgeBaseUploadFormProps) {
	const startDraft = useStartDraft();
	const [name, setName] = useState("");
	const [files, setFiles] = useState<File[]>([]);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const isUploading = startDraft.isPending;
	const trimmedName = name.trim();
	const knowledgeBaseId = addingTo?.id ?? knowledgeBaseIdFromName(name);
	const idProblem =
		addingTo || !trimmedName ? null : newIdProblem(knowledgeBaseId, knownIds);

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!addingTo && !trimmedName) {
			setFailureMessage("Name the knowledge base first.");
			return;
		}
		if (idProblem) {
			setFailureMessage(idProblem);
			return;
		}
		const selection = checkUploadSelection(files);
		if (!selection.ok) {
			setFailureMessage(selection.message);
			return;
		}
		setFailureMessage(null);
		try {
			const draft = await startDraft.mutateAsync({
				knowledgeBaseId,
				title: addingTo ? null : trimmedName,
				files,
			});
			await onStarted(draft.knowledge_base_id);
		} catch (error) {
			setFailureMessage(messageOf(error, "The upload could not start."));
		}
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="knowledge-base-upload-title"
			onSubmit={(event) => void submit(event)}
		>
			<h2 className="panel-title" id="knowledge-base-upload-title">
				{addingTo ? "Documents to add" : "Name and documents"}
			</h2>
			{!addingTo && (
				<div className="field">
					<label className="field-label" htmlFor="knowledge-base-name">
						Name
					</label>
					<input
						id="knowledge-base-name"
						className="field-input"
						value={name}
						maxLength={NAME_MAXIMUM_LENGTH}
						required
						aria-describedby="knowledge-base-id-hint"
						aria-invalid={idProblem ? true : undefined}
						disabled={isUploading}
						onChange={(event) => setName(event.target.value)}
					/>
					<p className="hint" id="knowledge-base-id-hint">
						{idProblem ?? (
							<>
								Id{" "}
								<code className="index-chip">
									{knowledgeBaseId || "set by the name"}
								</code>
							</>
						)}
					</p>
				</div>
			)}
			<DocumentDropZone
				files={files}
				isDisabled={isUploading}
				onFilesChange={setFiles}
			/>
			{addingTo && (
				<p className="hint">
					The whole knowledge base is rebuilt from every document, so concept
					paths can move. Review the result before publishing.
				</p>
			)}
			<div className="run-actions">
				<button
					type="submit"
					className="btn btn-primary"
					disabled={isUploading}
					aria-busy={isUploading || undefined}
				>
					{isUploading ? "Uploading" : "Upload and build"}
				</button>
			</div>
			{failureMessage && <Alert announces={false}>{failureMessage}</Alert>}
		</form>
	);
}
