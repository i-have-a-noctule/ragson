import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useSettledEmbeddingSelection } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { placeholderKeys } from "@/shared/lib/placeholder-keys";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	useDeleteIndex,
	useMakeDefaultIndex,
} from "../api/knowledge-base-mutations";
import {
	useIndexCatalog,
	useKnowledgeBases,
} from "../api/knowledge-base-queries";
import { indexesOf } from "../model/index-catalog";
import type { IndexInfo } from "../model/knowledge-base-types";
import { KnowledgeBaseLane } from "./KnowledgeBaseLane";

const SKELETON_LANE_COUNT = 3;

interface KnowledgeBasesPageProps {
	datasets?: ReactNode;
}

export function KnowledgeBasesPage({ datasets }: KnowledgeBasesPageProps) {
	const knowledgeBases = useKnowledgeBases();
	const catalogEmbedding = useSettledEmbeddingSelection();
	const knowledgeBaseList = knowledgeBases.data ?? [];
	const { catalog, isLoaded: isCatalogLoaded } = useIndexCatalog(
		knowledgeBases.data?.map((knowledgeBase) => knowledgeBase.id),
		catalogEmbedding,
	);
	const deleteIndex = useDeleteIndex();
	const makeDefaultIndex = useMakeDefaultIndex();
	const [buildFormFor, setBuildFormFor] = useState<string | null>(null);

	const removeIndex = (index: IndexInfo) =>
		deleteIndex.mutateAsync({
			knowledgeBaseId: index.knowledge_base_id,
			indexId: index.index_id,
			embedding: catalogEmbedding,
		});

	const promoteIndex = (index: IndexInfo) =>
		makeDefaultIndex.mutateAsync({
			knowledgeBaseId: index.knowledge_base_id,
			indexId: index.index_id,
			embedding: catalogEmbedding,
		});

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="knowledge-bases-title">
				<div className="inspector-head">
					<h1 className="display" id="knowledge-bases-title">
						Knowledge bases
					</h1>
					<Button asChild variant="primary">
						<Link to="/knowledge-bases/new">
							<Plus size={14} aria-hidden="true" />
							New knowledge base
						</Link>
					</Button>
				</div>
				<p className="subhead">
					Each knowledge base is a pipeline: its sources become OKF markdown,
					the markdown is split into chunks, and the chunks are embedded as
					vectors. Open a stage to change it.
				</p>
			</section>

			<div className="knowledge-base-lanes" aria-busy={!isCatalogLoaded}>
				{knowledgeBases.isPending &&
					placeholderKeys(SKELETON_LANE_COUNT).map((key) => (
						<span key={key} className="skeleton knowledge-base-lane-skeleton" />
					))}
				{knowledgeBases.isError && (
					<Alert>
						{messageOf(knowledgeBases.error, "Could not load knowledge bases.")}
						<Button
							type="button"
							variant="text"
							onClick={() => void knowledgeBases.refetch()}
						>
							Retry
						</Button>
					</Alert>
				)}
				{knowledgeBases.isSuccess && knowledgeBaseList.length === 0 && (
					<div className="knowledge-base-lane">
						<p>
							No knowledge base yet. Upload documents or import an OKF bundle to
							create the first one.
						</p>
					</div>
				)}
				{knowledgeBaseList.map((knowledgeBase) => (
					<KnowledgeBaseLane
						key={knowledgeBase.id}
						knowledgeBase={knowledgeBase}
						indexes={indexesOf(catalog, knowledgeBase.id)}
						loadError={catalog.loadErrorsByKnowledgeBase.get(knowledgeBase.id)}
						isBuildFormOpen={buildFormFor === knowledgeBase.id}
						onOpenBuildForm={() => setBuildFormFor(knowledgeBase.id)}
						onCloseBuildForm={() => setBuildFormFor(null)}
						onDeleteIndex={removeIndex}
						onMakeDefaultIndex={promoteIndex}
					/>
				))}
			</div>

			{datasets}
		</div>
	);
}
