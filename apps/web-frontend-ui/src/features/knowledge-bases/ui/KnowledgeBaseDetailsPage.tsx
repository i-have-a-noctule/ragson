import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Layers } from "lucide-react";
import { useSettledEmbeddingSelection } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageHeader } from "@/shared/ui/PageHeader";
import {
	useDeleteIndexes,
	useMakeDefaultIndex,
} from "../api/knowledge-base-mutations";
import {
	indexesQueryOptions,
	useKnowledgeBases,
} from "../api/knowledge-base-queries";
import { displayNameOf } from "../model/knowledge-base-details";
import type { KnowledgeBaseDetailsSearch } from "../model/knowledge-base-stages";
import type { IndexInfo } from "../model/knowledge-base-types";
import { KnowledgeBaseInspector } from "./KnowledgeBaseInspector";

interface KnowledgeBaseDetailsPageProps {
	knowledgeBaseId: string;
	search: KnowledgeBaseDetailsSearch;
}

/** Level 2 of the Knowledge bases section: everything about one knowledge base. */
export function KnowledgeBaseDetailsPage({
	knowledgeBaseId,
	search,
}: KnowledgeBaseDetailsPageProps) {
	const navigate = useNavigate();
	const knowledgeBases = useKnowledgeBases();
	const embedding = useSettledEmbeddingSelection();
	const indexes = useQuery(indexesQueryOptions(knowledgeBaseId, embedding));
	const deleteIndexes = useDeleteIndexes();
	const makeDefaultIndex = useMakeDefaultIndex();
	const knowledgeBase = knowledgeBases.data?.find(
		(each) => each.id === knowledgeBaseId,
	);
	const sectionSearch = { stage: search.stage };

	// A partial failure reaches the inspector as an error, which shows it in its notice.
	const removeIndexes = async (removed: IndexInfo[]) => {
		const outcome = await deleteIndexes.mutateAsync({
			knowledgeBaseId,
			indexIds: removed.map((index) => index.index_id),
			embedding,
		});
		const failure = batchFailureMessage(outcome, (indexId) => indexId);
		if (failure) throw new Error(failure);
	};

	const promoteIndex = (index: IndexInfo) =>
		makeDefaultIndex.mutateAsync({
			knowledgeBaseId: index.knowledge_base_id,
			indexId: index.index_id,
			embedding,
		});

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="knowledge-base-details-title">
				<BackLink
					to="/knowledge-bases"
					search={sectionSearch}
					label="Knowledge bases"
				/>
				<PageHeader
					icon={Layers}
					title={knowledgeBase ? displayNameOf(knowledgeBase) : knowledgeBaseId}
					titleId="knowledge-base-details-title"
					description="Its documents, the build track and every index."
				/>
			</section>

			{knowledgeBases.isError && (
				<Alert>
					{messageOf(
						knowledgeBases.error,
						"Could not load the knowledge base.",
					)}
					<Button
						type="button"
						variant="quiet"
						onClick={() => void knowledgeBases.refetch()}
					>
						Try again
					</Button>
				</Alert>
			)}
			{(knowledgeBases.isPending || indexes.isPending) && (
				<span className="skeleton skeleton-node" />
			)}
			{knowledgeBases.isSuccess && !knowledgeBase && (
				<EmptyState
					icon={Layers}
					title="Knowledge base not found"
					action={
						<Button asChild variant="secondary">
							<Link to="/knowledge-bases" search={sectionSearch}>
								Go to knowledge bases
							</Link>
						</Button>
					}
				>
					No knowledge base has the id {knowledgeBaseId}. It may have been
					deleted.
				</EmptyState>
			)}
			{knowledgeBase && !indexes.isPending && (
				<KnowledgeBaseInspector
					knowledgeBase={knowledgeBase}
					indexes={indexes.data ?? []}
					loadError={
						indexes.isError
							? messageOf(indexes.error, "Could not load indexes.")
							: undefined
					}
					onDeleteIndexes={removeIndexes}
					onMakeDefaultIndex={promoteIndex}
					onDeleted={() =>
						void navigate({ to: "/knowledge-bases", search: sectionSearch })
					}
				/>
			)}
		</div>
	);
}
