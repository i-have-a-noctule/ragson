import { Link, useNavigate } from "@tanstack/react-router";
import {
	CircleAlert,
	FileText,
	Layers,
	LayoutGrid,
	Plus,
	Upload,
} from "lucide-react";
import { useState } from "react";
import { useSettledEmbeddingSelection } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageHeader } from "@/shared/ui/PageHeader";
import { PanelGrid } from "@/shared/ui/Panel";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import { StatTile } from "@/shared/ui/StatTile";
import {
	useDeleteIndex,
	useMakeDefaultIndex,
} from "../api/knowledge-base-mutations";
import {
	useIndexCatalog,
	useKnowledgeBases,
} from "../api/knowledge-base-queries";
import { displayNameOf } from "../model/knowledge-base-details";
import {
	KNOWLEDGE_BASE_STAGES,
	type KnowledgeBasesSearch,
	knowledgeBasesByStage,
	openingStage,
} from "../model/knowledge-base-stages";
import {
	type KnowledgeBaseStats,
	knowledgeBaseStats,
} from "../model/knowledge-base-stats";
import type { IndexInfo } from "../model/knowledge-base-types";
import { DefaultIndexChooser } from "./DefaultIndexChooser";
import { KnowledgeBaseInspector } from "./KnowledgeBaseInspector";
import { KnowledgeBaseStageTabs } from "./KnowledgeBaseStageTabs";

function KnowledgeBaseStatTiles({ stats }: { stats: KnowledgeBaseStats }) {
	return (
		<PanelGrid>
			<StatTile
				icon={Layers}
				label="Knowledge bases"
				value={stats.total}
				note={`${stats.indexed} indexed`}
			/>
			<StatTile
				icon={FileText}
				label="Documents"
				value={formatInt(stats.documents)}
			/>
			<StatTile
				icon={LayoutGrid}
				label="Chunks"
				value={formatInt(stats.chunks)}
			/>
			<StatTile
				icon={CircleAlert}
				label="Failed to index"
				value={stats.failed}
				tone={stats.failed > 0 ? "alert" : undefined}
			/>
		</PanelGrid>
	);
}

function KnowledgeBasesSkeleton() {
	return (
		<div className="models-tabs" aria-busy="true">
			<span className="skeleton models-tabs-skeleton" />
			<span className="skeleton models-panel-skeleton" />
		</div>
	);
}

export function KnowledgeBasesPage({
	search,
}: {
	search: KnowledgeBasesSearch;
}) {
	const navigate = useNavigate();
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

	const groups = knowledgeBasesByStage(knowledgeBaseList, catalog);
	const stage = search.stage ?? openingStage(groups);
	const everyStaged = KNOWLEDGE_BASE_STAGES.flatMap((tab) => groups[tab]);
	const detailed = everyStaged.find(
		(staged) => staged.knowledgeBase.id === search.details,
	);
	const choosingIndexFor = everyStaged.find(
		(staged) => staged.knowledgeBase.id === search.defaultIndex,
	);
	const show = (next: KnowledgeBasesSearch) =>
		void navigate({
			to: "/knowledge-bases",
			search: { stage: search.stage, ...next },
		});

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

	const closeDetails = () => {
		setBuildFormFor(null);
		show({});
	};

	return (
		<div className="workspace-section">
			<PageHeader
				icon={Layers}
				title="Knowledge bases"
				titleId="knowledge-bases-title"
				description="The documents that experiments search. Upload them, then build a search index."
				actions={
					<Button asChild variant="primary">
						<Link to="/knowledge-bases/new">
							<Plus size={14} aria-hidden="true" />
							New knowledge base
						</Link>
					</Button>
				}
			/>
			{knowledgeBases.isError && (
				<Alert>
					{messageOf(knowledgeBases.error, "Could not load knowledge bases.")}
					<Button
						type="button"
						variant="quiet"
						onClick={() => void knowledgeBases.refetch()}
					>
						Try again
					</Button>
				</Alert>
			)}
			{knowledgeBases.isPending && <KnowledgeBasesSkeleton />}
			{knowledgeBases.isSuccess && knowledgeBaseList.length === 0 && (
				<EmptyState
					icon={Layers}
					title="No knowledge base yet"
					action={
						<Button asChild variant="secondary">
							<Link to="/knowledge-bases/new">
								<Upload size={14} aria-hidden="true" />
								Upload documents
							</Link>
						</Button>
					}
				>
					A knowledge base holds the documents that experiments search. Upload
					documents or import an OKF bundle to create the first one.
				</EmptyState>
			)}
			{knowledgeBaseList.length > 0 && (
				<>
					<KnowledgeBaseStatTiles
						stats={knowledgeBaseStats(knowledgeBaseList)}
					/>
					<KnowledgeBaseStageTabs
						groups={groups}
						stage={stage}
						isLoadingIndexes={!isCatalogLoaded}
						onStageChange={(next) => show({ stage: next })}
						onOpenDetails={(knowledgeBaseId) =>
							show({ details: knowledgeBaseId })
						}
						onOpenDefaultIndex={(knowledgeBaseId) =>
							show({ defaultIndex: knowledgeBaseId })
						}
					/>
				</>
			)}

			<SideDrawer
				isOpen={choosingIndexFor !== undefined}
				title="Default index"
				description={
					choosingIndexFor && displayNameOf(choosingIndexFor.knowledgeBase)
				}
				onClose={() => show({})}
			>
				{choosingIndexFor && (
					<DefaultIndexChooser
						key={choosingIndexFor.knowledgeBase.id}
						staged={choosingIndexFor}
						onMakeDefault={promoteIndex}
						onBuildIndex={() => {
							setBuildFormFor(choosingIndexFor.knowledgeBase.id);
							show({
								defaultIndex: choosingIndexFor.knowledgeBase.id,
								details: choosingIndexFor.knowledgeBase.id,
							});
						}}
					/>
				)}
			</SideDrawer>
			<SideDrawer
				isOpen={detailed !== undefined}
				isWide
				title={detailed ? displayNameOf(detailed.knowledgeBase) : null}
				back={
					choosingIndexFor
						? {
								label: "Default index",
								onBack: () => {
									setBuildFormFor(null);
									show({ defaultIndex: choosingIndexFor.knowledgeBase.id });
								},
							}
						: undefined
				}
				onClose={closeDetails}
			>
				{detailed && (
					<KnowledgeBaseInspector
						key={detailed.knowledgeBase.id}
						knowledgeBase={detailed.knowledgeBase}
						indexes={detailed.indexes}
						loadError={catalog.loadErrorsByKnowledgeBase.get(
							detailed.knowledgeBase.id,
						)}
						isBuildFormOpen={buildFormFor === detailed.knowledgeBase.id}
						onOpenBuildForm={() => setBuildFormFor(detailed.knowledgeBase.id)}
						onCloseBuildForm={() => setBuildFormFor(null)}
						onDeleteIndex={removeIndex}
						onMakeDefaultIndex={promoteIndex}
					/>
				)}
			</SideDrawer>
		</div>
	);
}
