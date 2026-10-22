import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, Plus } from "lucide-react";
import { Fragment, type SyntheticEvent, useState } from "react";
import { useKnowledgeBases } from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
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
import {
	casesInCategory,
	categoriesOf,
	withKnowledgeBaseAssignment,
} from "../model/dataset-cases";
import type {
	Dataset,
	DatasetCase,
	DatasetCaseDraft,
	DatasetMutationOutcome,
	DatasetPatch,
} from "../model/dataset-types";
import { DatasetCaseForm } from "./DatasetCaseForm";
import {
	DATASET_DESCRIPTION_MAXIMUM_LENGTH,
	DATASET_NAME_MAXIMUM_LENGTH,
} from "./DatasetCreateForm";
import { downloadDatasetFile } from "./download-dataset-file";
import { KnowledgeBasePicker } from "./KnowledgeBasePicker";

const ALL_CATEGORIES = "";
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
					{isSeedDataset && <span className="tag">Seed file</span>}
				</h2>
				{isSeedDataset && (
					<p className="hint">
						Edits are kept; the seed file only adds this dataset when it is
						missing.
					</p>
				)}
			</div>
			<div className="field">
				<label className="field-label" htmlFor="dataset-name">
					Name
				</label>
				<input
					id="dataset-name"
					className="field-input"
					value={name}
					maxLength={DATASET_NAME_MAXIMUM_LENGTH}
					required
					onChange={(event) => setName(event.target.value)}
				/>
			</div>
			<div className="field">
				<label className="field-label" htmlFor="dataset-description">
					Description
				</label>
				<textarea
					id="dataset-description"
					className="field-textarea"
					value={description}
					maxLength={DATASET_DESCRIPTION_MAXIMUM_LENGTH}
					onChange={(event) => setDescription(event.target.value)}
				/>
			</div>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<div className="run-actions">
				<button
					type="submit"
					className="btn btn-primary"
					disabled={!hasChanges || isSaving}
					aria-busy={isSaving || undefined}
				>
					<Check size={14} aria-hidden="true" />
					Save details
				</button>
			</div>
		</form>
	);
}

function AssignmentBlock({
	dataset,
	knowledgeBaseIds,
	onAssign,
}: {
	dataset: Dataset;
	knowledgeBaseIds: string[] | null;
	onAssign: (knowledgeBaseIds: string[]) => Promise<DatasetMutationOutcome>;
}) {
	const [isAssigning, setIsAssigning] = useState(false);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const toggle = async (knowledgeBaseId: string, isSelected: boolean) => {
		const nextKnowledgeBaseIds = withKnowledgeBaseAssignment(
			dataset.knowledge_base_ids,
			knowledgeBaseId,
			isSelected,
		);
		setIsAssigning(true);
		const outcome = await onAssign(nextKnowledgeBaseIds);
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
					Knowledge bases
				</h2>
				<p className="hint">
					Experiments can run this dataset only on the knowledge bases checked
					here.
				</p>
			</div>
			<KnowledgeBasePicker
				knowledgeBaseIds={knowledgeBaseIds}
				selectedKnowledgeBaseIds={new Set(dataset.knowledge_base_ids)}
				disabled={isAssigning}
				onToggle={(knowledgeBaseId, isSelected) =>
					void toggle(knowledgeBaseId, isSelected)
				}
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
					<label className="field-label" htmlFor="dataset-category-filter">
						Category
					</label>
					<select
						id="dataset-category-filter"
						className="select-input"
						value={activeCategory}
						onChange={(event) => setCategory(event.target.value)}
					>
						<option value={ALL_CATEGORIES}>All categories</option>
						{categories.map((categoryName) => (
							<option key={categoryName} value={categoryName}>
								{categoryName}
							</option>
						))}
					</select>
				</div>
			)}
			{failureMessage && <Alert>{failureMessage}</Alert>}
			{shownCases.length > 0 ? (
				<div className="table-scroll">
					<table className="scoreboard history-table">
						<caption className="sr-only">
							Questions with their expected answers
						</caption>
						<thead>
							<tr>
								<th scope="col">Question</th>
								<th scope="col">Expected answer</th>
								<th scope="col">Category</th>
								<th scope="col">Source paths</th>
								<th scope="col">
									<span className="sr-only">Actions</span>
								</th>
							</tr>
						</thead>
						<tbody>
							{shownCases.map((datasetCase) => (
								<Fragment key={datasetCase.case_id}>
									<tr>
										<th scope="row" className="history-question">
											{datasetCase.question}
										</th>
										<td>
											<span className="case-text">
												{datasetCase.expected_answer}
											</span>
										</td>
										<td>
											{datasetCase.category ?? (
												<span className="muted">None</span>
											)}
										</td>
										<td>
											{datasetCase.expected_source_paths.length ? (
												<span className="history-strategies">
													{datasetCase.expected_source_paths.join(", ")}
												</span>
											) : (
												<span className="muted">None</span>
											)}
										</td>
										<td>
											<div className="run-actions">
												<button
													type="button"
													className="btn btn-quiet"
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
												</button>
												<ConfirmButton
													label="Delete"
													confirmLabel={DELETE_CONFIRMATION_LABEL}
													onConfirm={() => remove(datasetCase)}
												/>
											</div>
										</td>
									</tr>
									{editingCaseId === datasetCase.case_id && (
										<tr>
											<td colSpan={CASE_TABLE_COLUMN_COUNT}>
												<DatasetCaseForm
													initialCase={datasetCase}
													submitLabel="Save case"
													SubmitIcon={Check}
													onSubmit={(draft) =>
														onSave(datasetCase.case_id, draft)
													}
													onCancel={() => setEditingCaseId(null)}
												/>
											</td>
										</tr>
									)}
								</Fragment>
							))}
						</tbody>
					</table>
				</div>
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
	const knowledgeBaseIds =
		useKnowledgeBases().data?.map((knowledgeBase) => knowledgeBase.id) ?? null;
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
				<Link className="btn btn-quiet" to="/datasets">
					Back to datasets
				</Link>
				{datasetQuery.isPending && <span className="skeleton skeleton-node" />}
				{datasetQuery.isError && (
					<Alert>
						<span>
							{messageOf(datasetQuery.error, "Could not load this dataset.")}
						</span>
						<button
							type="button"
							className="btn btn-quiet"
							onClick={() => void datasetQuery.refetch()}
						>
							Try again
						</button>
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
						<AssignmentBlock
							dataset={datasetQuery.data}
							knowledgeBaseIds={knowledgeBaseIds}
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
							<button
								type="button"
								className="btn btn-quiet"
								onClick={() => void exportToFile()}
							>
								Export JSON
							</button>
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
