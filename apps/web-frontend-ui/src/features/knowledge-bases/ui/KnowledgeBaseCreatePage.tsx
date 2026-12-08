import { useNavigate } from "@tanstack/react-router";
import { Layers } from "lucide-react";
import { useState } from "react";
import { useRoleDefault } from "@/features/providers";
import { isNotFound, messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import {
	useStartDraft,
	useStartImport,
} from "../api/knowledge-base-draft-mutations";
import {
	useFileHandling,
	useKnowledgeBaseDraft,
} from "../api/knowledge-base-draft-queries";
import { useKnowledgeBases } from "../api/knowledge-base-queries";
import {
	type CreationSetup,
	creationSteps,
	currentCreationStep,
	EMPTY_SETUP,
	type SetupStep,
	stepSummaries,
} from "../model/creation-steps";
import { groupByRoute, tableHandlingOf } from "../model/file-routes";
import { displayNameOf } from "../model/knowledge-base-details";
import {
	knowledgeBaseIdFromName,
	knowledgeBaseNamingFor,
} from "../model/knowledge-base-slug";
import type { ChunkingConfig } from "../model/knowledge-base-types";
import { organiseReadiness, sourceReadiness } from "../model/step-readiness";
import { ChunkingStep } from "./ChunkingStep";
import { CreationStepper } from "./CreationStepper";
import { DraftReview } from "./DraftReview";
import { IndexStep } from "./IndexStep";
import { OrganiseStep } from "./OrganiseStep";
import { SourceStep } from "./SourceStep";

const IMPORT_SKIP_REASON = "Skipped: the bundle is already organised";
const ADDING_SKIP_REASON = "Uses the organiser it was built with";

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
	const fileHandling = useFileHandling();
	const defaultLanguageModel = useRoleDefault("llm");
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
	const naming = knowledgeBaseNamingFor(
		setup.name,
		knowledgeBaseList.map(({ id }) => id),
	);
	const newKnowledgeBaseId = addingTo?.id ?? naming.knowledgeBaseId;
	const idProblem = addingTo || !trimmedName ? null : naming.problem;
	const takenBy = knowledgeBaseList.find(({ id }) => id === naming.takenById);
	const renaming =
		addingTo || !trimmedName || naming.problem || !naming.takenById
			? null
			: {
					typedName: trimmedName,
					createdAs: naming.name,
					takenByName: takenBy ? displayNameOf(takenBy) : naming.takenById,
					isRepeat: knowledgeBaseIdFromName(trimmedName) === naming.takenById,
				};
	const isUploading = startDraft.isPending || startImport.isPending;
	const routes = fileHandling.data?.routes;
	const documentNames = setup.documents.map((document) => document.name);
	const routeGroups = routes
		? groupByRoute(documentNames, (fileName) => fileName, routes)
		: [];
	// Added documents take the strategy the knowledge base was built with.
	const tabularStrategy =
		(addingTo ? addingTo.tabular_strategy : setup.tabularStrategy) ??
		fileHandling.data?.default_tabular_strategy ??
		null;
	const sourceStepReadiness = sourceReadiness({
		setup,
		isAddingToExisting: addingTo !== null,
		idProblem,
		unsupportedFileNames:
			routeGroups.find((group) => group.route === "unsupported")?.items ?? [],
	});
	const publishedTableHandling = routes
		? tableHandlingOf(
				knowledgeBase?.source_files.map((file) => file.file_name) ?? [],
				routes,
				knowledgeBase?.tabular_strategy,
			)
		: null;
	const languageModel =
		setup.languageModel === undefined
			? defaultLanguageModel
			: setup.languageModel;
	const organiseStepReadiness = organiseReadiness(
		setup.composer,
		languageModel,
	);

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
				title: addingTo ? null : naming.name,
				files: setup.documents,
				composer,
				tabularStrategy: addingTo ? null : setup.tabularStrategy,
				languageModel: composer === "agentic" ? languageModel : null,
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
				title: naming.name,
				files: setup.bundle,
			});
			await showDraft(started.knowledge_base_id);
		} catch (error) {
			setFailureMessage(messageOf(error, "The import could not start."));
		}
	};

	const continueFromSource = async () => {
		setFailureMessage(null);
		if (!sourceStepReadiness.ready) return;
		if (setup.source === "okf_bundle") return submitImport();
		if (addingTo) return submitDraft(null);
		setSetupStep("organise");
	};

	const continueFromOrganise = async () => {
		setFailureMessage(null);
		if (!setup.composer) return;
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
			{isAddingDocuments && knowledgeBase ? (
				<BackLink
					to="/knowledge-bases/$knowledgeBaseId"
					params={{ knowledgeBaseId: knowledgeBase.id }}
					label={displayNameOf(knowledgeBase)}
				/>
			) : (
				<BackLink to="/knowledge-bases" label="Knowledge bases" />
			)}
			<PageHeader
				icon={Layers}
				title={title}
				titleId="knowledge-base-create-title"
				description="5 steps. After you publish, you can leave and continue later from Knowledge bases."
			/>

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
								renaming={renaming}
								readiness={sourceStepReadiness}
								routes={routes}
								tabularStrategy={tabularStrategy}
								isBusy={isUploading}
								failureMessage={failureMessage}
								onSetupChange={setSetup}
								onContinue={() => void continueFromSource()}
							/>
						))}
					{current === "organise" && (
						<OrganiseStep
							composer={setup.composer}
							languageModel={languageModel}
							tabularStrategy={tabularStrategy}
							tabularStrategies={fileHandling.data?.tabular_strategies ?? []}
							routeGroups={
								routeGroups.length > 0
									? routeGroups
									: [{ route: "documents", items: documentNames }]
							}
							readiness={organiseStepReadiness}
							isStarting={isUploading}
							failureMessage={failureMessage}
							onComposerChange={(composer) => setSetup({ ...setup, composer })}
							onLanguageModelChange={(nextLanguageModel) =>
								setSetup({ ...setup, languageModel: nextLanguageModel })
							}
							onTabularStrategyChange={(tabularStrategy) =>
								setSetup({ ...setup, tabularStrategy })
							}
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
								variant="quiet"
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
							tableHandling={publishedTableHandling}
							onConfirm={setChunking}
						/>
					)}
					{current === "index" && knowledgeBaseId && chunking && (
						<IndexStep
							knowledgeBaseId={knowledgeBaseId}
							chunking={chunking}
							tableHandling={publishedTableHandling}
							onBack={() => setChunking(null)}
						/>
					)}
				</div>
			</div>
		</div>
	);
}
