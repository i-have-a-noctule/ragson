import { useNavigate } from "@tanstack/react-router";
import { Upload } from "lucide-react";
import { type ChangeEvent, type SyntheticEvent, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { useImportDatasetFile } from "../api/dataset-mutations";
import {
	DATASET_FILE_ACCEPT,
	datasetNameFromFile,
} from "../model/dataset-upload";
import { DATASET_NAME_MAXIMUM_LENGTH } from "./DatasetCreateForm";
import { KnowledgeBaseSelect } from "./KnowledgeBaseSelect";

export function DatasetImportForm() {
	const navigate = useNavigate();
	const importDatasetFile = useImportDatasetFile();
	const [file, setFile] = useState<File | null>(null);
	const [name, setName] = useState("");
	const [knowledgeBaseId, setKnowledgeBaseId] = useState<string | null>(null);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const isImporting = importDatasetFile.isPending;

	const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
		const chosenFile = event.currentTarget.files?.[0] ?? null;
		setFile(chosenFile);
		if (chosenFile && !name.trim())
			setName(datasetNameFromFile(chosenFile.name));
	};

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!file) {
			setFailureMessage("Choose a CSV or JSON file first.");
			return;
		}
		if (!knowledgeBaseId) {
			setFailureMessage("Pick the knowledge base these questions are about.");
			return;
		}
		setFailureMessage(null);
		try {
			const dataset = await importDatasetFile.mutateAsync({
				file,
				knowledgeBaseId,
				name,
			});
			await navigate({
				to: "/datasets/$datasetId",
				params: { datasetId: dataset.dataset_id },
			});
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not import the file."));
		}
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="dataset-import-title"
			onSubmit={(event) => void submit(event)}
		>
			<h2 className="panel-title" id="dataset-import-title">
				Import a CSV or JSON file
			</h2>
			<p className="hint">
				CSV columns: question, expected_answer, and optionally case_id, category
				and expected_source_paths separated by |. JSON files use the format of
				Export JSON.
			</p>
			<div className="field">
				<Label htmlFor="dataset-import-file">File</Label>
				<Input
					id="dataset-import-file"
					type="file"
					accept={DATASET_FILE_ACCEPT}
					disabled={isImporting}
					onChange={chooseFile}
				/>
			</div>
			<fieldset className="field">
				<legend className="field-label">Knowledge base</legend>
				<KnowledgeBaseSelect
					id="dataset-import-knowledge-base"
					value={knowledgeBaseId}
					disabled={isImporting}
					onChange={setKnowledgeBaseId}
				/>
			</fieldset>
			<div className="field">
				<Label htmlFor="dataset-import-name">Name</Label>
				<Input
					id="dataset-import-name"
					value={name}
					maxLength={DATASET_NAME_MAXIMUM_LENGTH}
					placeholder="Defaults to the file name"
					disabled={isImporting}
					onChange={(event) => setName(event.target.value)}
				/>
			</div>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="run-actions">
				<Button
					type="submit"
					variant="primary"
					disabled={isImporting}
					aria-busy={isImporting || undefined}
				>
					<Upload size={14} aria-hidden="true" />
					{isImporting ? "Importing file" : "Import file"}
				</Button>
			</div>
		</form>
	);
}
