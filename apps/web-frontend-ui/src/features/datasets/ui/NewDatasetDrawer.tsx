import { useNavigate } from "@tanstack/react-router";
import {
	AlignLeft,
	ArrowRight,
	Check,
	Download,
	FileUp,
	Layers,
	ListChecks,
	Plus,
	Tag,
	Upload,
} from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type ChangeEvent, type SyntheticEvent, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import { Textarea } from "@/shared/ui/textarea";
import {
	useCreateDataset,
	useImportDatasetFile,
} from "../api/dataset-mutations";
import {
	CASE_TEMPLATE_FILE_NAME,
	caseTemplateCsv,
} from "../model/case-template";
import {
	checkDatasetFile,
	type DatasetFileCheck,
} from "../model/dataset-file-check";
import {
	DATASET_FILE_ACCEPT,
	datasetNameFromFile,
} from "../model/dataset-upload";
import {
	DATASET_DESCRIPTION_MAXIMUM_LENGTH,
	DATASET_NAME_MAXIMUM_LENGTH,
	NEW_DATASET_METHODS,
	type NewDatasetMethod,
	type NewDatasetRequest,
	newDatasetProblem,
} from "../model/new-dataset";
import { CaseFieldsGuide } from "./CaseFieldsGuide";
import { DatasetFileCheckSummary } from "./DatasetFileCheckSummary";
import { downloadTextFile } from "./download-dataset-file";
import { KnowledgeBaseSelect } from "./KnowledgeBaseSelect";

const METHOD_CHOICES: Record<
	NewDatasetMethod,
	{ title: string; meta: string }
> = {
	generate: {
		title: "Generate with an agent",
		meta: "Reads the knowledge base, plans a mix of question types and keeps only the cases it can quote.",
	},
	import: {
		title: "Import a file",
		meta: "A CSV file with one case per row, from the template, or a JSON file from Export JSON.",
	},
	empty: {
		title: "Write cases by hand",
		meta: "Start empty and type each case, with its answer, category and sources, in the case grid.",
	},
};

function NewDatasetForm({ request }: { request: NewDatasetRequest }) {
	const navigate = useNavigate();
	const createDataset = useCreateDataset();
	const importDatasetFile = useImportDatasetFile();
	const [knowledgeBaseId, setKnowledgeBaseId] = useState(
		request.knowledgeBaseId,
	);
	const [method, setMethod] = useState(request.method);
	const [file, setFile] = useState<File | null>(null);
	const [fileCheck, setFileCheck] = useState<DatasetFileCheck | null>(null);
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const isWorking = createDataset.isPending || importDatasetFile.isPending;

	const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
		const chosenFile = event.currentTarget.files?.[0] ?? null;
		setFile(chosenFile);
		setFileCheck(null);
		setFailureMessage(null);
		if (!chosenFile) return;
		if (!name.trim()) setName(datasetNameFromFile(chosenFile.name));
		setFileCheck(checkDatasetFile(chosenFile.name, await chosenFile.text()));
	};

	const openDataset = (datasetId: string) =>
		navigate({ to: "/datasets/$datasetId", params: { datasetId } });

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		const problem = newDatasetProblem({
			method,
			knowledgeBaseId,
			hasFile: file !== null,
			fileErrorCount: fileCheck?.errors.length ?? 0,
			name,
		});
		if (problem || !knowledgeBaseId) {
			setFailureMessage(problem);
			return;
		}
		setFailureMessage(null);
		try {
			if (method === "generate") {
				await navigate({
					to: "/datasets/generate",
					search: { knowledgeBaseId },
				});
			} else if (method === "import" && file) {
				const dataset = await importDatasetFile.mutateAsync({
					file,
					knowledgeBaseId,
					name,
				});
				await openDataset(dataset.dataset_id);
			} else {
				const dataset = await createDataset.mutateAsync({
					name: name.trim(),
					description: description.trim(),
					knowledge_base_ids: [knowledgeBaseId],
					cases: [],
				});
				await openDataset(dataset.dataset_id);
			}
		} catch (error) {
			setFailureMessage(
				messageOf(
					error,
					method === "import"
						? "Could not import the file."
						: "Could not create the dataset.",
				),
			);
		}
	};

	return (
		<form
			className="drawer-form"
			noValidate
			aria-label="New dataset"
			onSubmit={(event) => void submit(event)}
		>
			<fieldset className="field">
				<legend className="field-label">
					<Layers className="field-label-icon" aria-hidden="true" />
					Knowledge base
				</legend>
				<KnowledgeBaseSelect
					id="new-dataset-knowledge-base"
					value={knowledgeBaseId}
					disabled={isWorking}
					onChange={setKnowledgeBaseId}
				/>
				<p className="hint">
					The questions are about this knowledge base, and experiments run them
					on it.
				</p>
			</fieldset>
			<fieldset className="field">
				<legend className="field-label">
					<ListChecks className="field-label-icon" aria-hidden="true" />
					How do you want to fill it?
				</legend>
				<div className="options">
					{NEW_DATASET_METHODS.map((choice) => (
						<label key={choice} className="option">
							<input
								type="radio"
								name="new-dataset-method"
								value={choice}
								checked={method === choice}
								disabled={isWorking}
								onChange={() => setMethod(choice)}
							/>
							<span className="option-box" aria-hidden="true">
								<Check />
							</span>
							<span className="option-text">
								<span className="option-title">
									{METHOD_CHOICES[choice].title}
								</span>
								<span className="option-meta">
									{METHOD_CHOICES[choice].meta}
								</span>
							</span>
						</label>
					))}
				</div>
			</fieldset>
			{method === "generate" && (
				<p className="hint">
					Next you pick the language model and how many cases the agent writes.
				</p>
			)}
			{method === "import" && (
				<>
					<div className="file-template">
						<p className="hint">
							Start from the template: it has every column and three example
							cases to replace.
						</p>
						<Button
							type="button"
							variant="secondary"
							onClick={() =>
								downloadTextFile(
									caseTemplateCsv(),
									CASE_TEMPLATE_FILE_NAME,
									"text/csv",
								)
							}
						>
							<Download size={14} aria-hidden="true" />
							Download CSV template
						</Button>
					</div>
					<div className="field">
						<Label htmlFor="new-dataset-file" icon={FileUp}>
							File
						</Label>
						<Input
							id="new-dataset-file"
							type="file"
							accept={DATASET_FILE_ACCEPT}
							disabled={isWorking}
							aria-describedby="new-dataset-file-hint"
							onChange={(event) => void chooseFile(event)}
						/>
						<p className="hint" id="new-dataset-file-hint">
							The file is checked here before anything is uploaded.
						</p>
						{file && fileCheck && (
							<DatasetFileCheckSummary
								check={fileCheck}
								rowLabel={
									file.name.toLowerCase().endsWith(".json") ? "Case" : "Row"
								}
							/>
						)}
					</div>
					<div className="field">
						<Label htmlFor="new-dataset-import-name" icon={Tag}>
							Name
						</Label>
						<Input
							id="new-dataset-import-name"
							value={name}
							maxLength={DATASET_NAME_MAXIMUM_LENGTH}
							placeholder="Defaults to the file name"
							disabled={isWorking}
							onChange={(event) => setName(event.target.value)}
						/>
					</div>
					<CaseFieldsGuide showsColumns />
				</>
			)}
			{method === "empty" && (
				<>
					<div className="field">
						<Label htmlFor="new-dataset-name" icon={Tag}>
							Name
						</Label>
						<Input
							id="new-dataset-name"
							value={name}
							maxLength={DATASET_NAME_MAXIMUM_LENGTH}
							required
							disabled={isWorking}
							onChange={(event) => setName(event.target.value)}
						/>
					</div>
					<div className="field">
						<Label htmlFor="new-dataset-description" icon={AlignLeft}>
							Description
						</Label>
						<Textarea
							id="new-dataset-description"
							value={description}
							maxLength={DATASET_DESCRIPTION_MAXIMUM_LENGTH}
							disabled={isWorking}
							onChange={(event) => setDescription(event.target.value)}
						/>
					</div>
					<CaseFieldsGuide showsColumns={false} />
					<p className="hint">
						After you create the dataset, its case grid opens with one row per
						case and one column per field.
					</p>
				</>
			)}
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="drawer-actions">
				<Button asChild variant="quiet">
					<DialogPrimitive.Close>Cancel</DialogPrimitive.Close>
				</Button>
				<Button
					type="submit"
					variant="primary"
					disabled={
						isWorking ||
						(method === "import" && (fileCheck?.errors.length ?? 0) > 0)
					}
					aria-busy={isWorking || undefined}
				>
					{method === "generate" && (
						<>
							Continue
							<ArrowRight size={14} aria-hidden="true" />
						</>
					)}
					{method === "import" && (
						<>
							<Upload size={14} aria-hidden="true" />
							{isWorking ? "Importing file" : "Import file"}
						</>
					)}
					{method === "empty" && (
						<>
							<Plus size={14} aria-hidden="true" />
							{isWorking ? "Creating dataset" : "Create dataset"}
						</>
					)}
				</Button>
			</div>
		</form>
	);
}

export function NewDatasetDrawer({
	request,
	onClose,
}: {
	request: NewDatasetRequest | null;
	onClose: () => void;
}) {
	return (
		<SideDrawer
			isOpen={request !== null}
			title="New dataset"
			description="Questions with expected answers about one knowledge base."
			onClose={onClose}
		>
			{request && <NewDatasetForm request={request} />}
		</SideDrawer>
	);
}
