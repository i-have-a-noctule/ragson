import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
	ArrowRightIcon,
	CheckIcon,
	ListChecksIcon,
	PlusIcon,
	UploadIcon,
	XIcon,
} from "@/shared/ui/icons";
import { StepBar } from "@/shared/ui/StepBar";
import {
	useDiscardDraft,
	usePublishDraft,
} from "../api/knowledge-base-draft-mutations";
import { useFileHandling } from "../api/knowledge-base-draft-queries";
import {
	type DraftStep,
	draftStepOf,
	ignoredFilesNote,
} from "../model/draft-steps";
import type { KnowledgeBaseDraft } from "../model/knowledge-base-draft-types";
import { CreationStepHeading } from "./CreationStepHeading";
import { DraftFileOutcomes } from "./DraftFileOutcomes";
import { DraftPreview } from "./DraftPreview";
import { DraftProgress } from "./DraftProgress";
import { ValidationReport } from "./ValidationReport";

const REVIEWABLE_HINT =
	"Publishing adds it to every screen. Then you build an index, so experiments can search it.";

const VALIDATION_ERRORS_HINT =
	"Fix the errors in the validation report below before publishing.";

const STEP_HEADINGS: Record<Exclude<DraftStep, "published">, string> = {
	processing: "Building the bundle",
	review: "Review the bundle",
	failed: "The bundle could not be built",
};

const FAILED_HINTS: Record<KnowledgeBaseDraft["mode"], string> = {
	create: "Fix the documents and upload them again.",
	add_documents: "Fix the documents and upload them again.",
	import_bundle: "Fix the bundle and import it again.",
};

interface DraftReviewProps {
	draft: KnowledgeBaseDraft;
	isPublished: boolean;
	onPublished: () => void;
	onDiscarded: () => Promise<void>;
}

/** The last view of the wizard: the published knowledge base and the way to its first index. */
function PublishedView({ draft }: { draft: KnowledgeBaseDraft }) {
	return (
		<EmptyState
			icon={CheckIcon}
			title={`${draft.title} is published`}
			action={
				<div className="run-actions">
					<Button asChild variant="quiet">
						<Link to="/knowledge-bases">
							Go to knowledge bases
							<ArrowRightIcon size={14} aria-hidden="true" />
						</Link>
					</Button>
					<Button asChild variant="primary">
						<Link
							to="/knowledge-bases/new-index"
							search={{
								knowledgeBaseId: draft.knowledge_base_id,
								from: "created",
							}}
						>
							<PlusIcon size={14} aria-hidden="true" />
							Create index
							<ArrowRightIcon size={14} aria-hidden="true" />
						</Link>
					</Button>
				</div>
			}
		>
			Build an index to search it in experiments.
		</EmptyState>
	);
}

export function DraftReview({
	draft,
	isPublished,
	onPublished,
	onDiscarded,
}: DraftReviewProps) {
	const publishDraft = usePublishDraft();
	const discardDraft = useDiscardDraft();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const step = draftStepOf(draft.status);
	const isProcessed = step !== "processing";
	const isReviewable = step === "review";
	const isAddingDocuments = draft.mode === "add_documents";
	const hasValidationErrors = draft.findings.some(
		(finding) => finding.severity === "error",
	);
	const isPublishing = publishDraft.isPending || draft.status === "publishing";
	const routes = useFileHandling().data?.routes;

	const publish = async () => {
		setFailureMessage(null);
		try {
			await publishDraft.mutateAsync(draft.knowledge_base_id);
			onPublished();
		} catch (error) {
			setFailureMessage(messageOf(error, "The draft could not be published."));
		}
	};

	const discard = async () => {
		setFailureMessage(null);
		try {
			await discardDraft.mutateAsync(draft.knowledge_base_id);
			await onDiscarded();
		} catch (error) {
			setFailureMessage(messageOf(error, "The draft could not be discarded."));
		}
	};

	if (isPublished || step === "published")
		return <PublishedView draft={draft} />;

	return (
		<section className="record-form" aria-labelledby="draft-review-title">
			<StepBar
				heading={
					<CreationStepHeading
						step="review"
						titleId="draft-review-title"
						icon={ListChecksIcon}
					>
						{STEP_HEADINGS[step]}
					</CreationStepHeading>
				}
				actions={
					isProcessed && (
						<>
							<ConfirmButton
								labelIcon={XIcon}
								tone="danger"
								variant="quiet"
								label={
									isReviewable ? "Discard draft" : "Discard and start over"
								}
								confirmLabel="Discard for good"
								disabled={isPublishing}
								onConfirm={discard}
							/>
							{isReviewable && (
								<Button
									type="button"
									variant="primary"
									disabled={isPublishing || hasValidationErrors}
									aria-busy={isPublishing || undefined}
									onClick={() => void publish()}
								>
									<UploadIcon size={14} aria-hidden="true" />
									{isPublishing ? "Publishing" : "Publish knowledge base"}
								</Button>
							)}
						</>
					)
				}
			/>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			{isProcessed && (
				<p className="hint">
					{!isReviewable
						? FAILED_HINTS[draft.mode]
						: hasValidationErrors
							? VALIDATION_ERRORS_HINT
							: REVIEWABLE_HINT}
				</p>
			)}
			{step === "processing" && (
				<DraftProgress
					status={draft.status}
					mode={draft.mode}
					progress={draft.progress}
				/>
			)}
			{step === "failed" && draft.error && <Alert>{draft.error}</Alert>}
			{isProcessed && draft.tree.length > 0 && (
				<DraftPreview
					knowledge_base_id={draft.knowledge_base_id}
					tree={draft.tree}
					layout={draft.layout}
				/>
			)}
			{isProcessed && draft.validators_run.length > 0 && (
				<ValidationReport
					findings={draft.findings}
					validators_run={draft.validators_run}
				/>
			)}
			<DraftFileOutcomes
				files={draft.files}
				isAddingDocuments={isAddingDocuments}
				routes={routes}
				isBundleBuilt={isProcessed}
			/>
			{isProcessed && draft.ignored_files.length > 0 && (
				<p className="hint">{ignoredFilesNote(draft.ignored_files)}</p>
			)}
			{isProcessed && draft.usage.prompt_tokens > 0 && (
				<p className="hint">
					The agent used {formatInt(draft.usage.prompt_tokens)} prompt tokens
					and {formatInt(draft.usage.completion_tokens)} completion tokens.
				</p>
			)}
		</section>
	);
}
