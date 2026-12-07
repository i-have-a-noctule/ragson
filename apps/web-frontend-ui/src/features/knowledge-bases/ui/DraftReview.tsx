import { Link } from "@tanstack/react-router";
import { ListChecks, Upload, X } from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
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
import { tableHandlingOf } from "../model/file-routes";
import type { KnowledgeBaseDraft } from "../model/knowledge-base-draft-types";
import { DraftFileOutcomes } from "./DraftFileOutcomes";
import { DraftPreview } from "./DraftPreview";
import { DraftProgress } from "./DraftProgress";
import { ValidationReport } from "./ValidationReport";

const REVIEWABLE_HINT =
	"Publishing adds it to every screen. Next you choose how it is chunked and indexed.";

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
	onPublished: () => Promise<void>;
	onDiscarded: () => Promise<void>;
}

export function DraftReview({
	draft,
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
	const profilesTables =
		tableHandlingOf(
			draft.files.map((file) => file.file_name),
			routes ?? [],
			draft.tabular_strategy,
		) === "table_profiles";

	const publish = async () => {
		setFailureMessage(null);
		try {
			await publishDraft.mutateAsync(draft.knowledge_base_id);
			await onPublished();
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

	if (step === "published") {
		return (
			<div className="record-form">
				<p className="form-note">
					{draft.knowledge_base_id} is published. Build an index for it before
					running questions against it.
				</p>
				<div className="run-actions">
					<Button asChild variant="secondary">
						<Link to="/knowledge-bases">Go to knowledge bases</Link>
					</Button>
				</div>
			</div>
		);
	}

	return (
		<section className="record-form" aria-labelledby="draft-review-title">
			<StepBar
				heading={
					<h2 className="panel-title" id="draft-review-title">
						<ListChecks className="title-icon" aria-hidden="true" />
						{STEP_HEADINGS[step]}
					</h2>
				}
				actions={
					isProcessed && (
						<>
							<ConfirmButton
								labelIcon={X}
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
									<Upload size={14} aria-hidden="true" />
									{isPublishing ? "Publishing" : "Publish and choose chunking"}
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
					profilesTables={profilesTables}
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
				tabularStrategy={draft.tabular_strategy ?? null}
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
