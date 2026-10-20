import { useNavigate } from "@tanstack/react-router";
import { isNotFound, messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { useKnowledgeBaseDraft } from "../api/knowledge-base-draft-queries";
import { useKnowledgeBases } from "../api/knowledge-base-queries";
import { DraftReview } from "./DraftReview";
import { KnowledgeBaseUploadForm } from "./KnowledgeBaseUploadForm";

interface KnowledgeBaseCreatePageProps {
	knowledgeBaseId?: string;
}

export function KnowledgeBaseCreatePage({
	knowledgeBaseId,
}: KnowledgeBaseCreatePageProps) {
	const navigate = useNavigate();
	const knowledgeBases = useKnowledgeBases();
	const draft = useKnowledgeBaseDraft(knowledgeBaseId ?? null);
	const knowledgeBaseList = knowledgeBases.data ?? [];
	const uploadedKnowledgeBase =
		knowledgeBaseList.find(
			(knowledgeBase) =>
				knowledgeBase.id === knowledgeBaseId &&
				knowledgeBase.origin === "uploaded",
		) ?? null;
	const isAddingDocuments =
		uploadedKnowledgeBase !== null || draft.data?.mode === "add_documents";
	const hasLostDraft = draft.isError && isNotFound(draft.error);
	const hasNoDraft = !knowledgeBaseId || hasLostDraft;

	const showDraft = (draftKnowledgeBaseId: string) =>
		navigate({
			to: "/knowledge-bases/new",
			search: { knowledgeBaseId: draftKnowledgeBaseId },
			replace: true,
		});

	const startOver = () =>
		isAddingDocuments
			? Promise.resolve()
			: navigate({ to: "/knowledge-bases/new", search: {}, replace: true });

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="knowledge-base-create-title">
				<h1 className="display" id="knowledge-base-create-title">
					{isAddingDocuments
						? `Add documents to ${knowledgeBaseId}`
						: "New knowledge base"}
				</h1>
				<p className="subhead">
					Upload documents and they are converted to Markdown, grouped into
					topics and checked against the Open Knowledge Format. Review the
					result, then publish it and build an index from the Knowledge bases
					screen.
				</p>
			</section>

			{hasLostDraft && !uploadedKnowledgeBase && (
				<p className="hint" role="status">
					No draft is in progress for {knowledgeBaseId}. Drafts are dropped when
					the server restarts, so upload the documents again.
				</p>
			)}
			{hasNoDraft && knowledgeBases.isPending && (
				<span className="skeleton skeleton-node" />
			)}
			{hasNoDraft && !knowledgeBases.isPending && (
				<KnowledgeBaseUploadForm
					addingTo={uploadedKnowledgeBase}
					knownIds={knowledgeBaseList.map((knowledgeBase) => knowledgeBase.id)}
					onStarted={showDraft}
				/>
			)}
			{!hasNoDraft && draft.isPending && (
				<span className="skeleton skeleton-node" />
			)}
			{!hasNoDraft && draft.isError && (
				<Alert>
					{messageOf(draft.error, "Could not load the draft.")}{" "}
					<button
						type="button"
						className="text-btn"
						onClick={() => void draft.refetch()}
					>
						Retry
					</button>
				</Alert>
			)}
			{!hasNoDraft && draft.data && (
				<DraftReview
					draft={draft.data}
					onPublished={async () => {
						await navigate({ to: "/knowledge-bases" });
					}}
					onDiscarded={startOver}
				/>
			)}
		</div>
	);
}
