import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, Plus } from "lucide-react";
import { Fragment, type SyntheticEvent, useState } from "react";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import { Textarea } from "@/shared/ui/textarea";
import {
	useAddDatasetCase,
	useAssignDatasetKnowledgeBases,
	useDeleteDataset,
	useDeleteDatasetCase,
	useExportDataset,
	useUpdateDataset,
	useUpdateDatasetCase,
} from "../api/dataset-mutations";
import { datasetQueryOptions } from "../api/dataset-queries";
import { casesInCategory, categoriesOf } from "../model/dataset-cases";
import { primaryKnowledgeBaseId } from "../model/dataset-knowledge-bases";
import type {
	Dataset,
	DatasetCase,
	DatasetCaseDraft,
	DatasetMutationOutcome,
	DatasetPatch,
} from "../model/dataset-types";
import { categoryLabel } from "../model/query-types";
import { DatasetCaseForm } from "./DatasetCaseForm";
import {
	DATASET_DESCRIPTION_MAXIMUM_LENGTH,
	DATASET_NAME_MAXIMUM_LENGTH,
} from "./DatasetCreateForm";
import { DatasetGenerationBlock } from "./DatasetGenerationBlock";
import { DatasetSourceTag } from "./DatasetSourceTag";
import { downloadDatasetFile } from "./download-dataset-file";
import { KnowledgeBaseSelect } from "./KnowledgeBaseSelect";

const ALL_CATEGORIES = "all-categories";
const DELETE_CONFIRMATION_LABEL = "Delete for good";
const CASE_TABLE_COLUMN_COUNT = 5;

interface DatasetEditorPageProps {
	datasetId: string;
}

async function outcomeOf(
	mutation: Promise<unknown>,
	fallbackMessage: string,
): Promise<DatasetMutationOutcome> {
	try {
		await mutation;
		return { ok: true };
	} catch (error) {
		return { ok: false, message: messageOf(error, fallbackMessage) };
	}
}

function DetailsBlock({
	dataset,
	onSave,
}: {
	dataset: Dataset;
	onSave: (patch: DatasetPatch) => Promise<DatasetMutationOutcome>;
}) {
	const [name, setName] = useState(dataset.name);
	const [description, setDescription] = useState(dataset.description);
	const [isSaving, setIsSaving] = useState(false);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const hasChanges =
		name.trim() !== dataset.name || description.trim() !== dataset.description;
	const isSeedDataset = dataset.source === "seed";

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!name.trim()) {
			setFailureMessage("Name the dataset first.");
			return;
		}
		setIsSaving(true);
		const outcome = await onSave({
			name: name.trim(),
			description: description.trim(),
		});
		setIsSaving(false);
		setFailureMessage(outcome.ok ? null : outcome.message);
	};

	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="dataset-details-title"
			onSubmit={(event) => void submit(event)}
		>
			<div className="block-head">
				<h2 className="panel-title" id="dataset-details-title">
					{dataset.name}{" "}
					{dataset.source !== "user" && (
						<DatasetSourceTag source={dataset.source} />
					)}
				</h2>
				{isSeedDataset && (
					<p className="hint">
						Edits are kept; the seed file only adds this dataset when it is
						missing.
					</p>
				)}
			</div>
			<div className="field">
				<Label htmlFor="dataset-name">Name</Label>
				<Input
					id="dataset-name"
					value={name}
					maxLength={DATASET_NAME_MAXIMUM_LENGTH}
					required
					onChange={(event) => setName(event.target.value)}
				/>
			</div>
			<div className="field">
				<Label htmlFor="dataset-description">Description</Label>
				<Textarea
					id="dataset-description"
					value={description}
					maxLength={DATASET_DESCRIPTION_MAXIMUM_LENGTH}
					onChange={(event) => setDescription(event.target.value)}
				/>
			</div>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="run-actions">
				<Button
					type="submit"
					variant="primary"
					disabled={!hasChanges || isSaving}
					aria-busy={isSaving || undefined}
				>
					<Check size={14} aria-hidden="true" />
					Save details
				</Button>
			</div>
		</form>
	);
}

function AssignmentBlock({
	dataset,
	onAssign,
}: {
	dataset: Dataset;
	onAssign: (knowledgeBaseIds: string[]) => Promise<DatasetMutationOutcome>;
}) {
	const [isAssigning, setIsAssigning] = useState(false);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const linkedCount = dataset.knowledge_base_ids.length;
	const isLinkedToSeveral = linkedCount > 1;
	const primaryKnowledgeBase = primaryKnowledgeBaseId(
		dataset.knowledge_base_ids,
	);

	const choose = async (knowledgeBaseId: string) => {
		setIsAssigning(true);
		const outcome = await onAssign([knowledgeBaseId]);
		setIsAssigning(false);
		setFailureMessage(outcome.ok ? null : outcome.message);
	};

	return (
		<section
			className="block"
			aria-labelledby="dataset-knowledge-bases-title"
			aria-busy={isAssigning}
		>
			<div className="block-head">
				<h2 className="panel-title" id="dataset-knowledge-bases-title">
					Knowledge base
				</h2>
				<p className="hint">
					Experiments run this dataset on the knowledge base its questions are
					about.
				</p>
			</div>
			{isLinkedToSeveral && primaryKnowledgeBase && (
				<div className="choice-note">
					<p className="hint">
						This dataset is linked to {linkedCount} knowledge bases. Saving
						keeps only the one you choose.
					</p>
					<Button
						type="button"
						variant="quiet"
						disabled={isAssigning}
						onClick={() => void choose(primaryKnowledgeBase)}
					>
						Keep only {primaryKnowledgeBase}
					</Button>
				</div>
			)}
			<KnowledgeBaseSelect
				id="dataset-knowledge-base"
				value={primaryKnowledgeBase}
				disabled={isAssigning}
				onChange={(knowledgeBaseId) => void choose(knowledgeBaseId)}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
		</section>
	);
}

function CasesBlock({
	dataset,
	onAdd,
	onSave,
	onRemove,
}: {
	dataset: Dataset;
	onAdd: (draft: DatasetCaseDraft) => Promise<DatasetMutationOutcome>;
	onSave: (
		caseId: string,
		draft: DatasetCaseDraft,
	) => Promise<DatasetMutationOutcome>;
	onRemove: (caseId: string) => Promise<DatasetMutationOutcome>;
}) {
	const [category, setCategory] = useState(ALL_CATEGORIES);
	const [editingCaseId, setEditingCaseId] = useState<string | null>(null);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const categories = categoriesOf(dataset.cases);
	const activeCategory = categories.includes(category)
		? category
		: ALL_CATEGORIES;
	const shownCases = casesInCategory(
		dataset.cases,
		activeCategory === ALL_CATEGORIES ? null : activeCategory,
	);

	const remove = async (datasetCase: DatasetCase) => {
		const outcome = await onRemove(datasetCase.case_id);
		setFailureMessage(outcome.ok ? null : outcome.message);
	};

	return (
		<section className="block" aria-labelledby="dataset-cases-title">
			<div className="block-head">
				<h2 className="panel-title" id="dataset-cases-title">
					Cases <span className="tag">{formatInt(dataset.cases.length)}</span>
				</h2>
				<p className="hint">
					Expected source paths are relative to the knowledge base folder, for
					example policies/paid-time-off-policy.md. Paths that a knowledge base
					does not have are skipped when an experiment runs on it.
				</p>
			</div>
			{categories.length > 0 && (
				<div className="field">
					<Label htmlFor="dataset-category-filter">Category</Label>
					<Select value={activeCategory} onValueChange={setCategory}>
						<SelectTrigger id="dataset-category-filter">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={ALL_CATEGORIES}>All categories</SelectItem>
							{categories.map((categoryName) => (
								<SelectItem key={categoryName} value={categoryName}>
									{categoryLabel(categoryName)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			)}
			{failureMessage && <Alert>{failureMessage}</Alert>}
			{shownCases.length > 0 ? (
				<Table
					className="history-table"
					containerClassName="table-scroll-capped"
				>
					<caption className="sr-only">
						Questions with their expected answers
					</caption>
					<TableHeader>
						<TableRow>
							<TableHead scope="col">Question</TableHead>
							<TableHead scope="col">Expected answer</TableHead>
							<TableHead scope="col">Category</TableHead>
							<TableHead scope="col">Source paths</TableHead>
							<TableHead scope="col">
								<span className="sr-only">Actions</span>
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{shownCases.map((datasetCase) => (
							<Fragment key={datasetCase.case_id}>
								<TableRow>
									<TableHead scope="row" className="history-question">
										{datasetCase.question}
									</TableHead>
									<TableCell>
										<span className="case-text">
											{datasetCase.expected_answer}
										</span>
									</TableCell>
									<TableCell>
										{datasetCase.category ? (
											categoryLabel(datasetCase.category)
										) : (
											<span className="muted">None</span>
										)}
									</TableCell>
									<TableCell>
										{datasetCase.expected_source_paths.length ? (
											<span className="history-strategies">
												{datasetCase.expected_source_paths.join(", ")}
											</span>
										) : (
											<span className="muted">None</span>
										)}
									</TableCell>
									<TableCell>
										<div className="run-actions">
											<Button
												type="button"
												variant="quiet"
												aria-expanded={editingCaseId === datasetCase.case_id}
												onClick={() =>
													setEditingCaseId(
														editingCaseId === datasetCase.case_id
															? null
															: datasetCase.case_id,
													)
												}
											>
												Edit
											</Button>
											<ConfirmButton
												label="Delete"
												confirmLabel={DELETE_CONFIRMATION_LABEL}
												onConfirm={() => remove(datasetCase)}
											/>
										</div>
									</TableCell>
								</TableRow>
								{editingCaseId === datasetCase.case_id && (
									<TableRow>
										<TableCell colSpan={CASE_TABLE_COLUMN_COUNT}>
											<DatasetCaseForm
												initialCase={datasetCase}
												submitLabel="Save case"
												SubmitIcon={Check}
												onSubmit={(draft) => onSave(datasetCase.case_id, draft)}
												onCancel={() => setEditingCaseId(null)}
											/>
										</TableCell>
									</TableRow>
								)}
							</Fragment>
						))}
					</TableBody>
				</Table>
			) : (
				<div className="history-empty">
					<p>No cases yet. Add the first question below.</p>
				</div>
			)}
			<h3 className="block-title">Add a case</h3>
			<DatasetCaseForm
				submitLabel="Add case"
				SubmitIcon={Plus}
				onSubmit={onAdd}
			/>
		</section>
	);
}

export function DatasetEditorPage({ datasetId }: DatasetEditorPageProps) {
	const navigate = useNavigate();
	const datasetQuery = useQuery(datasetQueryOptions(datasetId));
	const updateDataset = useUpdateDataset(datasetId);
	const assignKnowledgeBases = useAssignDatasetKnowledgeBases();
	const addCase = useAddDatasetCase(datasetId);
	const updateCase = useUpdateDatasetCase(datasetId);
	const deleteCase = useDeleteDatasetCase(datasetId);
	const exportDataset = useExportDataset();
	const deleteDataset = useDeleteDataset();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const exportToFile = async () => {
		try {
			downloadDatasetFile(
				await exportDataset.mutateAsync(datasetId),
				`${datasetId}.json`,
			);
			setFailureMessage(null);
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not export the dataset."));
		}
	};

	const removeDataset = async () => {
		try {
			await deleteDataset.mutateAsync(datasetId);
			await navigate({ to: "/datasets" });
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not delete the dataset."));
		}
	};

	return (
		<div className="workspace-section">
			<div className="history-detail" aria-busy={datasetQuery.isPending}>
				<Button asChild variant="quiet">
					<Link to="/datasets">Back to datasets</Link>
				</Button>
				{datasetQuery.isPending && <span className="skeleton skeleton-node" />}
				{datasetQuery.isError && (
					<Alert>
						<span>
							{messageOf(datasetQuery.error, "Could not load this dataset.")}
						</span>
						{isRetryable(datasetQuery.error) && (
							<Button
								type="button"
								variant="quiet"
								onClick={() => void datasetQuery.refetch()}
							>
								Try again
							</Button>
						)}
					</Alert>
				)}
				{datasetQuery.isSuccess && (
					<>
						<DetailsBlock
							key={datasetQuery.data.dataset_id}
							dataset={datasetQuery.data}
							onSave={(patch) =>
								outcomeOf(
									updateDataset.mutateAsync(patch),
									"Could not save the dataset.",
								)
							}
						/>
						{datasetQuery.data.generation && (
							<DatasetGenerationBlock
								generation={datasetQuery.data.generation}
							/>
						)}
						<AssignmentBlock
							dataset={datasetQuery.data}
							onAssign={(nextKnowledgeBaseIds) =>
								outcomeOf(
									assignKnowledgeBases.mutateAsync({
										datasetId,
										knowledgeBaseIds: nextKnowledgeBaseIds,
									}),
									"Could not change the knowledge bases.",
								)
							}
						/>
						<CasesBlock
							dataset={datasetQuery.data}
							onAdd={(draft) =>
								outcomeOf(addCase.mutateAsync(draft), "Could not add the case.")
							}
							onSave={(caseId, draft) =>
								outcomeOf(
									updateCase.mutateAsync({ caseId, draft }),
									"Could not save the case.",
								)
							}
							onRemove={(caseId) =>
								outcomeOf(
									deleteCase.mutateAsync(caseId),
									"Could not delete the case.",
								)
							}
						/>
						{failureMessage && <Alert>{failureMessage}</Alert>}
						<div className="run-actions">
							<Button
								type="button"
								variant="quiet"
								onClick={() => void exportToFile()}
							>
								Export JSON
							</Button>
							<ConfirmButton
								label="Delete dataset"
								confirmLabel={DELETE_CONFIRMATION_LABEL}
								onConfirm={removeDataset}
							/>
						</div>
					</>
				)}
			</div>
		</div>
	);
}
