import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Check, Plus, Upload, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type ChangeEvent, type SyntheticEvent, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import {
	useCreateDataset,
	useImportDatasetFile,
} from "../api/dataset-mutations";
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
		meta: "A CSV with question and expected_answer columns, or a JSON file from Export JSON.",
	},
	empty: {
		title: "Write cases by hand",
		meta: "Start empty and add questions in the dataset's case grid.",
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
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const isWorking = createDataset.isPending || importDatasetFile.isPending;

	const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
		const chosenFile = event.currentTarget.files?.[0] ?? null;
		setFile(chosenFile);
		if (chosenFile && !name.trim())
			setName(datasetNameFromFile(chosenFile.name));
	};

	const openDataset = (datasetId: string) =>
		navigate({ to: "/datasets/$datasetId", params: { datasetId } });

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		const problem = newDatasetProblem({
			method,
			knowledgeBaseId,
			hasFile: file !== null,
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
			className="drawer-body scroll-visible"
			noValidate
			aria-label="New dataset"
			onSubmit={(event) => void submit(event)}
		>
			<fieldset className="field">
				<legend className="field-label">Knowledge base</legend>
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
				<legend className="field-label">How do you want to fill it?</legend>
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
					<div className="field">
						<Label htmlFor="new-dataset-file">File</Label>
						<Input
							id="new-dataset-file"
							type="file"
							accept={DATASET_FILE_ACCEPT}
							disabled={isWorking}
							aria-describedby="new-dataset-file-hint"
							onChange={chooseFile}
						/>
						<p className="hint" id="new-dataset-file-hint">
							CSV columns: question, expected_answer, and optionally case_id,
							category and expected_source_paths separated by |.
						</p>
					</div>
					<div className="field">
						<Label htmlFor="new-dataset-import-name">Name</Label>
						<Input
							id="new-dataset-import-name"
							value={name}
							maxLength={DATASET_NAME_MAXIMUM_LENGTH}
							placeholder="Defaults to the file name"
							disabled={isWorking}
							onChange={(event) => setName(event.target.value)}
						/>
					</div>
				</>
			)}
			{method === "empty" && (
				<>
					<div className="field">
						<Label htmlFor="new-dataset-name">Name</Label>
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
						<Label htmlFor="new-dataset-description">Description</Label>
						<Textarea
							id="new-dataset-description"
							value={description}
							maxLength={DATASET_DESCRIPTION_MAXIMUM_LENGTH}
							disabled={isWorking}
							onChange={(event) => setDescription(event.target.value)}
						/>
					</div>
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
					disabled={isWorking}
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
		<DialogPrimitive.Root
			open={request !== null}
			onOpenChange={(isOpen) => !isOpen && onClose()}
		>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="drawer-backdrop" />
				<DialogPrimitive.Content className="drawer">
					<div className="drawer-panel">
						<header className="drawer-head">
							<div className="drawer-heading">
								<DialogPrimitive.Title className="drawer-title">
									New dataset
								</DialogPrimitive.Title>
								<DialogPrimitive.Description className="hint">
									Questions with expected answers about one knowledge base.
								</DialogPrimitive.Description>
							</div>
							<DialogPrimitive.Close
								className="drawer-close"
								aria-label="Close"
							>
								<X aria-hidden="true" />
							</DialogPrimitive.Close>
						</header>
						{request && <NewDatasetForm request={request} />}
					</div>
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
