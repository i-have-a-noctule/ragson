import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
	AlignLeft,
	Check,
	Database,
	Download,
	Layers,
	List,
	Tag,
	Trash2,
} from "lucide-react";
import { type SyntheticEvent, useState } from "react";
import { displayNameOf, useKnowledgeBases } from "@/features/knowledge-bases";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Textarea } from "@/shared/ui/textarea";
import {
	useDeleteTestset,
	useExportTestset,
	useUpdateTestset,
} from "../api/testset-mutations";
import { testsetQueryOptions } from "../api/testset-queries";
import {
	NO_KNOWLEDGE_BASE_LABEL,
	primaryKnowledgeBaseId,
} from "../model/testset-knowledge-bases";
import type {
	Testset,
	TestsetMutationOutcome,
	TestsetPatch,
} from "../model/testset-types";
import {
	TESTSET_DESCRIPTION_MAXIMUM_LENGTH,
	TESTSET_NAME_MAXIMUM_LENGTH,
} from "../model/new-testset";
import { CaseGrid } from "./CaseGrid";
import { TestsetGenerationBlock } from "./TestsetGenerationBlock";
import { TestsetSourceTag } from "./TestsetSourceTag";
import { downloadTestsetFile } from "./download-testset-file";

const DELETE_CONFIRMATION_LABEL = "Delete for good";

interface TestsetEditorPageProps {
	testsetId: string;
}

async function outcomeOf(
	mutation: Promise<unknown>,
	fallbackMessage: string,
): Promise<TestsetMutationOutcome> {
	try {
		await mutation;
		return { ok: true };
	} catch (error) {
		return { ok: false, message: messageOf(error, fallbackMessage) };
	}
}

function DetailsBlock({
	testset,
	onSave,
}: {
	testset: Testset;
	onSave: (patch: TestsetPatch) => Promise<TestsetMutationOutcome>;
}) {
	const [name, setName] = useState(testset.name);
	const [description, setDescription] = useState(testset.description);
	const [isSaving, setIsSaving] = useState(false);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const hasChanges =
		name.trim() !== testset.name || description.trim() !== testset.description;
	const isSeedTestset = testset.source === "seed";

	const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!name.trim()) {
			setFailureMessage("Name the testset first.");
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
			aria-labelledby="testset-details-title"
			onSubmit={(event) => void submit(event)}
		>
			<div className="block-head">
				<h2 className="panel-title" id="testset-details-title">
					<Database className="title-icon" aria-hidden="true" />
					Details
				</h2>
				{isSeedTestset && (
					<p className="hint">
						Edits are kept; the seed file only adds this testset when it is
						missing.
					</p>
				)}
			</div>
			<div className="field">
				<Label htmlFor="testset-name" icon={Tag}>
					Name
				</Label>
				<Input
					id="testset-name"
					value={name}
					maxLength={TESTSET_NAME_MAXIMUM_LENGTH}
					required
					onChange={(event) => setName(event.target.value)}
				/>
			</div>
			<div className="field">
				<Label htmlFor="testset-description" icon={AlignLeft}>
					Description
				</Label>
				<Textarea
					id="testset-description"
					value={description}
					maxLength={TESTSET_DESCRIPTION_MAXIMUM_LENGTH}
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

/** The knowledge base the questions are about. It is fixed: the cases only make sense against its documents. */
function KnowledgeBaseFact({ testset }: { testset: Testset }) {
	const knowledgeBases = useKnowledgeBases();
	const knowledgeBaseId = primaryKnowledgeBaseId(testset.knowledge_base_ids);
	const knowledgeBase = knowledgeBases.data?.find(
		(candidate) => candidate.id === knowledgeBaseId,
	);
	return (
		<section className="block" aria-labelledby="testset-knowledge-base-title">
			<div className="block-head">
				<h2 className="panel-title" id="testset-knowledge-base-title">
					<Layers className="title-icon" aria-hidden="true" />
					Knowledge base
				</h2>
				<p className="hint">
					The questions are about this knowledge base. Experiments run on it.
				</p>
			</div>
			{knowledgeBases.isPending && knowledgeBaseId && (
				<span className="skeleton skeleton-option" />
			)}
			{!knowledgeBases.isPending && (
				<p className="testset-knowledge-base">
					{knowledgeBase ? (
						displayNameOf(knowledgeBase)
					) : (
						<span className="data-table-muted">
							{knowledgeBaseId
								? `${knowledgeBaseId}, not on this server`
								: NO_KNOWLEDGE_BASE_LABEL}
						</span>
					)}
					{knowledgeBase && !knowledgeBase.ingested && (
						<span className="tag tag-warn">No index</span>
					)}
				</p>
			)}
		</section>
	);
}

export function TestsetEditorPage({ testsetId }: TestsetEditorPageProps) {
	const navigate = useNavigate();
	const testsetQuery = useQuery(testsetQueryOptions(testsetId));
	const updateTestset = useUpdateTestset(testsetId);
	const exportTestset = useExportTestset();
	const deleteTestset = useDeleteTestset();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const exportToFile = async () => {
		try {
			downloadTestsetFile(
				await exportTestset.mutateAsync(testsetId),
				`${testsetId}.json`,
			);
			setFailureMessage(null);
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not export the testset."));
		}
	};

	const removeTestset = async () => {
		try {
			await deleteTestset.mutateAsync(testsetId);
			await navigate({ to: "/testsets" });
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not delete the testset."));
		}
	};

	return (
		<div className="workspace-section">
			<div className="history-detail" aria-busy={testsetQuery.isPending}>
				<BackLink to="/testsets" label="Testsets" />
				{testsetQuery.isSuccess && (
					<PageHeader
						icon={List}
						title={testsetQuery.data.name}
						titleId="testset-editor-title"
						description={
							<span className="testset-editor-facts">
								<TestsetSourceTag source={testsetQuery.data.source} />
								{formatInt(testsetQuery.data.cases.length)}{" "}
								{testsetQuery.data.cases.length === 1 ? "case" : "cases"}
							</span>
						}
						actions={
							<>
								<Button
									type="button"
									variant="quiet"
									disabled={exportTestset.isPending}
									aria-busy={exportTestset.isPending || undefined}
									onClick={() => void exportToFile()}
								>
									<Download size={14} aria-hidden="true" />
									Export JSON
								</Button>
								<span className="testset-editor-danger">
									<ConfirmButton
										labelIcon={Trash2}
										label="Delete testset"
										confirmLabel={DELETE_CONFIRMATION_LABEL}
										tone="danger"
										variant="quiet"
										onConfirm={removeTestset}
									/>
								</span>
							</>
						}
					/>
				)}
				{failureMessage && <Alert>{failureMessage}</Alert>}
				{testsetQuery.isPending && <span className="skeleton skeleton-node" />}
				{testsetQuery.isError && (
					<Alert>
						<span>
							{messageOf(testsetQuery.error, "Could not load this testset.")}
						</span>
						{isRetryable(testsetQuery.error) && (
							<Button
								type="button"
								variant="quiet"
								onClick={() => void testsetQuery.refetch()}
							>
								Try again
							</Button>
						)}
					</Alert>
				)}
				{testsetQuery.isSuccess && (
					<>
						<DetailsBlock
							key={testsetQuery.data.testset_id}
							testset={testsetQuery.data}
							onSave={(patch) =>
								outcomeOf(
									updateTestset.mutateAsync(patch),
									"Could not save the testset.",
								)
							}
						/>
						<KnowledgeBaseFact testset={testsetQuery.data} />
						<CaseGrid testset={testsetQuery.data} />
						{testsetQuery.data.generation && (
							<TestsetGenerationBlock
								generation={testsetQuery.data.generation}
							/>
						)}
					</>
				)}
			</div>
		</div>
	);
}
