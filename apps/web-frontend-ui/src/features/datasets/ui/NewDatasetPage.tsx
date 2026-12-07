import { Link, useNavigate } from "@tanstack/react-router";
import {
	AlignLeft,
	ArrowRight,
	Check,
	Database,
	Download,
	FileUp,
	Layers,
	ListChecks,
	Plus,
	Tag,
	Upload,
} from "lucide-react";
import { type ChangeEvent, type SyntheticEvent, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { PageHeader } from "@/shared/ui/PageHeader";
import { StepBar } from "@/shared/ui/StepBar";
import { Textarea } from "@/shared/ui/textarea";
import {
	useCreateDataset,
	useImportDatasetFile,
} from "../api/dataset-mutations";
import {
	type CaseDraftProblem,
	type CaseDraftRow,
	emptyCaseDraftRow,
	readCaseDraftRows,
} from "../model/case-drafts";
import {
	CASE_TEMPLATE_FILE_NAME,
	caseTemplateHref,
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
	DEFAULT_NEW_DATASET_METHOD,
	NEW_DATASET_METHODS,
	type NewDatasetMethod,
	type NewDatasetSearch,
	newDatasetProblem,
} from "../model/new-dataset";
import { CaseDraftRows } from "./CaseDraftRows";
import { CaseFieldsGuide } from "./CaseFieldsGuide";
import { DatasetFileCheckSummary } from "./DatasetFileCheckSummary";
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
		meta: "Type the cases here, one at a time, with the same fields as the case grid.",
	},
};

function NewDatasetForm({ search }: { search: NewDatasetSearch }) {
	const navigate = useNavigate();
	const createDataset = useCreateDataset();
	const importDatasetFile = useImportDatasetFile();
	const [knowledgeBaseId, setKnowledgeBaseId] = useState(
		search.knowledgeBaseId ?? null,
	);
	const [method, setMethod] = useState(
		search.method ?? DEFAULT_NEW_DATASET_METHOD,
	);
	const [file, setFile] = useState<File | null>(null);
	const [fileCheck, setFileCheck] = useState<DatasetFileCheck | null>(null);
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [caseRows, setCaseRows] = useState<CaseDraftRow[]>(() => [
		emptyCaseDraftRow(crypto.randomUUID()),
	]);
	const [caseProblems, setCaseProblems] = useState<CaseDraftProblem[]>([]);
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

	// Once problems show, they follow the typing, so a fixed field loses its error at once.
	const changeCaseRows = (rows: CaseDraftRow[]) => {
		setCaseRows(rows);
		if (caseProblems.length) setCaseProblems(readCaseDraftRows(rows).problems);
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
		const typedCases = readCaseDraftRows(caseRows);
		if (method === "empty") {
			setCaseProblems(typedCases.problems);
			if (typedCases.problems.length) {
				setFailureMessage(typedCases.problems[0].message);
				return;
			}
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
					cases: typedCases.cases,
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
			className="record-form"
			noValidate
			aria-labelledby="new-dataset-step-title"
			onSubmit={(event) => void submit(event)}
		>
			<StepBar
				heading={
					<h2 className="panel-title" id="new-dataset-step-title">
						<ListChecks className="title-icon" aria-hidden="true" />
						Where do the cases come from?
					</h2>
				}
				actions={
					<>
						<Button asChild variant="quiet">
							<Link to="/datasets">Cancel</Link>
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
					</>
				}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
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
						<Button asChild variant="text">
							<a href={caseTemplateHref()} download={CASE_TEMPLATE_FILE_NAME}>
								<Download size={14} aria-hidden="true" />
								Download CSV template
							</a>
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
					<CaseFieldsGuide />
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
					<CaseDraftRows
						rows={caseRows}
						problems={caseProblems}
						disabled={isWorking}
						onRowsChange={changeCaseRows}
					/>
				</>
			)}
		</form>
	);
}

/** Level 2 of the Datasets section: the screen that the New dataset action opens. */
export function NewDatasetPage({ search }: { search: NewDatasetSearch }) {
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="new-dataset-title">
				<BackLink to="/datasets" label="Datasets" />
				<PageHeader
					icon={Database}
					title="New dataset"
					titleId="new-dataset-title"
					description="Questions with expected answers about one knowledge base."
				/>
			</section>
			<NewDatasetForm search={search} />
		</div>
	);
}
