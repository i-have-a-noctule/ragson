import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { isNotFound, messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	useStartDraft,
	useStartImport,
} from "../api/knowledge-base-draft-mutations";
import { useKnowledgeBaseDraft } from "../api/knowledge-base-draft-queries";
import { useKnowledgeBases } from "../api/knowledge-base-queries";
import { checkBundleSelection } from "../model/bundle-selection";
import {
	type CreationSetup,
	creationSteps,
	currentCreationStep,
	EMPTY_SETUP,
	type SetupStep,
	stepSummaries,
} from "../model/creation-steps";
import {
	knowledgeBaseIdFromName,
	newKnowledgeBaseIdProblem,
} from "../model/knowledge-base-slug";
import type { ChunkingConfig } from "../model/knowledge-base-types";
import { checkUploadSelection } from "../model/upload-limits";
import { ChunkingStep } from "./ChunkingStep";
import { CreationStepper } from "./CreationStepper";
import { DraftReview } from "./DraftReview";
import { IndexStep } from "./IndexStep";
import { OrganiseStep } from "./OrganiseStep";
import { SourceStep } from "./SourceStep";

const IMPORT_SKIP_REASON = "Skipped: the bundle is already organised";
const ADDING_SKIP_REASON = "Uses the organiser it was built with";
const CHOOSE_ORGANISER_MESSAGE = "Choose who organises the documents.";
const NAME_FIRST_MESSAGE = "Name the knowledge base first.";

interface KnowledgeBaseCreatePageProps {
	knowledgeBaseId?: string;
	step?: "chunking";
}

export function KnowledgeBaseCreatePage({
	knowledgeBaseId,
	step,
}: KnowledgeBaseCreatePageProps) {
	const navigate = useNavigate();
	const isPublished = step === "chunking";
	const knowledgeBases = useKnowledgeBases();
	const draft = useKnowledgeBaseDraft(knowledgeBaseId ?? null, {
		isLive: !isPublished,
	});
	const startDraft = useStartDraft();
	const startImport = useStartImport();
	const [setup, setSetup] = useState<CreationSetup>(EMPTY_SETUP);
	const [setupStep, setSetupStep] = useState<SetupStep>("source");
	const [chunking, setChunking] = useState<ChunkingConfig | null>(null);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const knowledgeBaseList = knowledgeBases.data ?? [];
	const knowledgeBase =
		knowledgeBaseList.find(({ id }) => id === knowledgeBaseId) ?? null;
	const uploadedKnowledgeBase =
		knowledgeBase?.origin === "uploaded" ? knowledgeBase : null;
	const hasLostDraft = !isPublished && draft.isError && isNotFound(draft.error);
	const hasDraft = !isPublished && Boolean(knowledgeBaseId) && !hasLostDraft;
	const addingTo = hasDraft || isPublished ? null : uploadedKnowledgeBase;
	const isAddingDocuments =
		addingTo !== null || draft.data?.mode === "add_documents";
	const isImport = draft.data
		? draft.data.mode === "import_bundle"
		: setup.source === "okf_bundle" || knowledgeBase?.origin === "imported";
	const current = currentCreationStep({
		isPublished,
		hasChunking: chunking !== null,
		hasDraft,
		setupStep,
	});
	const steps = creationSteps({
		current,
		organiseSkipReason: isImport
			? IMPORT_SKIP_REASON
			: isAddingDocuments
				? ADDING_SKIP_REASON
				: null,
		summaries: stepSummaries({
			setup,
			draft: draft.data,
			publishedKnowledgeBase: isPublished ? knowledgeBase : null,
			chunking,
		}),
	});

	const trimmedName = setup.name.trim();
	const newKnowledgeBaseId =
		addingTo?.id ?? knowledgeBaseIdFromName(setup.name);
	const idProblem =
		addingTo || !trimmedName
			? null
			: newKnowledgeBaseIdProblem(
					newKnowledgeBaseId,
					knowledgeBaseList.map(({ id }) => id),
				);
	const isUploading = startDraft.isPending || startImport.isPending;

	const showDraft = (draftKnowledgeBaseId: string) =>
		navigate({
			to: "/knowledge-bases/new",
			search: { knowledgeBaseId: draftKnowledgeBaseId },
			replace: true,
		});

	const submitDraft = async (composer: CreationSetup["composer"]) => {
		try {
			const started = await startDraft.mutateAsync({
				knowledgeBaseId: newKnowledgeBaseId,
				title: addingTo ? null : trimmedName,
				files: setup.documents,
				composer,
			});
			await showDraft(started.knowledge_base_id);
		} catch (error) {
			setFailureMessage(messageOf(error, "The upload could not start."));
		}
	};

	const submitImport = async () => {
		try {
			const started = await startImport.mutateAsync({
				knowledgeBaseId: newKnowledgeBaseId,
				title: trimmedName,
				files: setup.bundle,
			});
			await showDraft(started.knowledge_base_id);
		} catch (error) {
			setFailureMessage(messageOf(error, "The import could not start."));
		}
	};

	const continueFromSource = async () => {
		setFailureMessage(null);
		if (!addingTo && !trimmedName) return setFailureMessage(NAME_FIRST_MESSAGE);
		if (idProblem) return setFailureMessage(idProblem);
		const selection =
			setup.source === "documents"
				? checkUploadSelection(setup.documents)
				: checkBundleSelection(setup.bundle);
		if (!selection.ok) return setFailureMessage(selection.message);
		if (setup.source === "okf_bundle") return submitImport();
		if (addingTo) return submitDraft(null);
		setSetupStep("organise");
	};

	const continueFromOrganise = async () => {
		setFailureMessage(null);
		if (!setup.composer) return setFailureMessage(CHOOSE_ORGANISER_MESSAGE);
		await submitDraft(setup.composer);
	};

	const startOver = async () => {
		const canReorganise =
			setup.source === "documents" && setup.documents.length > 0;
		setSetupStep(canReorganise ? "organise" : "source");
		if (!isAddingDocuments)
			await navigate({ to: "/knowledge-bases/new", search: {}, replace: true });
	};

	const title = isPublished
		? `Index ${knowledgeBaseId}`
		: isAddingDocuments
			? `Add documents to ${knowledgeBaseId}`
			: "New knowledge base";

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="knowledge-base-create-title">
				<h1 className="display" id="knowledge-base-create-title">
					{title}
				</h1>
				<p className="subhead">
					Start from documents or from an OKF bundle you already have. Documents
					are converted to Markdown and organised into concepts, either on this
					server or by an AI agent. Review the bundle, publish it, then choose
					how it is chunked and build its index.
				</p>
			</section>

			{hasLostDraft && !uploadedKnowledgeBase && (
				<p className="hint" role="status">
					No draft is in progress for {knowledgeBaseId}. Drafts are dropped when
					the server restarts, so upload again.
				</p>
			)}

			<div className="creation-wizard">
				<CreationStepper steps={steps} />
				<div className="creation-panel">
					{current === "source" &&
						(knowledgeBases.isPending ? (
							<span className="skeleton skeleton-node" />
						) : (
							<SourceStep
								addingTo={addingTo}
								setup={setup}
								knowledgeBaseId={newKnowledgeBaseId}
								idProblem={idProblem}
								isBusy={isUploading}
								failureMessage={failureMessage}
								onSetupChange={setSetup}
								onContinue={() => void continueFromSource()}
							/>
						))}
					{current === "organise" && (
						<OrganiseStep
							composer={setup.composer}
							documentCount={setup.documents.length}
							isStarting={isUploading}
							failureMessage={failureMessage}
							onComposerChange={(composer) => setSetup({ ...setup, composer })}
							onBack={() => {
								setFailureMessage(null);
								setSetupStep("source");
							}}
							onContinue={() => void continueFromOrganise()}
						/>
					)}
					{current === "review" && draft.isPending && (
						<span className="skeleton skeleton-node" />
					)}
					{current === "review" && draft.isError && (
						<Alert>
							{messageOf(draft.error, "Could not load the draft.")}{" "}
							<Button
								type="button"
								variant="text"
								onClick={() => void draft.refetch()}
							>
								Retry
							</Button>
						</Alert>
					)}
					{current === "review" && draft.data && knowledgeBaseId && (
						<DraftReview
							draft={draft.data}
							onPublished={async () => {
								await navigate({
									to: "/knowledge-bases/new",
									search: { knowledgeBaseId, step: "chunking" },
									replace: true,
								});
							}}
							onDiscarded={startOver}
						/>
					)}
					{current === "chunking" && knowledgeBaseId && (
						<ChunkingStep
							knowledgeBaseId={knowledgeBaseId}
							documentCount={knowledgeBase?.documents}
							onConfirm={setChunking}
						/>
					)}
					{current === "index" && knowledgeBaseId && chunking && (
						<IndexStep
							knowledgeBaseId={knowledgeBaseId}
							chunking={chunking}
							onBack={() => setChunking(null)}
						/>
					)}
				</div>
			</div>
		</div>
	);
}
