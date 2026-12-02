import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
	ArrowLeft,
	Check,
	Database,
	Download,
	Layers,
	List,
} from "lucide-react";
import { type SyntheticEvent, useState } from "react";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Textarea } from "@/shared/ui/textarea";
import {
	useAssignDatasetKnowledgeBases,
	useDeleteDataset,
	useExportDataset,
	useUpdateDataset,
} from "../api/dataset-mutations";
import { datasetQueryOptions } from "../api/dataset-queries";
import { primaryKnowledgeBaseId } from "../model/dataset-knowledge-bases";
import type {
	Dataset,
	DatasetMutationOutcome,
	DatasetPatch,
} from "../model/dataset-types";
import {
	DATASET_DESCRIPTION_MAXIMUM_LENGTH,
	DATASET_NAME_MAXIMUM_LENGTH,
} from "../model/new-dataset";
import { CaseGrid } from "./CaseGrid";
import { DatasetGenerationBlock } from "./DatasetGenerationBlock";
import { DatasetSourceTag } from "./DatasetSourceTag";
import { downloadDatasetFile } from "./download-dataset-file";
import { KnowledgeBaseSelect } from "./KnowledgeBaseSelect";

const DELETE_CONFIRMATION_LABEL = "Delete for good";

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
					<Database className="title-icon" aria-hidden="true" />
					Details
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
					<Layers className="title-icon" aria-hidden="true" />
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
						variant="secondary"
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

export function DatasetEditorPage({ datasetId }: DatasetEditorPageProps) {
	const navigate = useNavigate();
	const datasetQuery = useQuery(datasetQueryOptions(datasetId));
	const updateDataset = useUpdateDataset(datasetId);
	const assignKnowledgeBases = useAssignDatasetKnowledgeBases();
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
				<div className="inspector-head">
					<Button asChild variant="quiet">
						<Link to="/datasets">
							<ArrowLeft size={14} aria-hidden="true" />
							Datasets
						</Link>
					</Button>
				</div>
				{datasetQuery.isSuccess && (
					<PageHeader
						icon={List}
						eyebrow="Datasets"
						title={datasetQuery.data.name}
						titleId="dataset-editor-title"
						description={
							<span className="dataset-editor-facts">
								<DatasetSourceTag source={datasetQuery.data.source} />
								{formatInt(datasetQuery.data.cases.length)}{" "}
								{datasetQuery.data.cases.length === 1 ? "case" : "cases"}
							</span>
						}
						actions={
							<>
								<Button
									type="button"
									variant="quiet"
									disabled={exportDataset.isPending}
									aria-busy={exportDataset.isPending || undefined}
									onClick={() => void exportToFile()}
								>
									<Download size={14} aria-hidden="true" />
									Export JSON
								</Button>
								<span className="dataset-editor-danger">
									<ConfirmButton
										label="Delete dataset"
										confirmLabel={DELETE_CONFIRMATION_LABEL}
										tone="danger"
										variant="quiet"
										onConfirm={removeDataset}
									/>
								</span>
							</>
						}
					/>
				)}
				{failureMessage && <Alert>{failureMessage}</Alert>}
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
						<CaseGrid dataset={datasetQuery.data} />
					</>
				)}
			</div>
		</div>
	);
}
