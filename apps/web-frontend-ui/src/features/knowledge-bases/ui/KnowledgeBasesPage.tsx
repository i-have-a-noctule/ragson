import { Link } from "@tanstack/react-router";
import {
	Activity,
	CircleAlert,
	Cpu,
	Database,
	FileText,
	Info,
	Layers,
	LayoutGrid,
	Plus,
	Scissors,
} from "lucide-react";
import { useState } from "react";
import { useSettledEmbeddingSelection } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { placeholderKeys } from "@/shared/lib/placeholder-keys";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Panel, PanelGrid } from "@/shared/ui/Panel";
import { StatTile } from "@/shared/ui/StatTile";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	useDeleteIndex,
	useMakeDefaultIndex,
} from "../api/knowledge-base-mutations";
import {
	useIndexCatalog,
	useKnowledgeBases,
} from "../api/knowledge-base-queries";
import { chunkerLabelOf } from "../model/chunkers";
import {
	type IndexHealthRow,
	indexesOf,
	indexHealthRows,
} from "../model/index-catalog";
import { displayNameOf } from "../model/knowledge-base-details";
import {
	type IndexBlocker,
	indexBlocker,
	type KnowledgeBaseStats,
	knowledgeBaseStats,
} from "../model/knowledge-base-stats";
import type { IndexInfo } from "../model/knowledge-base-types";
import { IndexStatusPill } from "./KnowledgeBaseIndexes";
import { KnowledgeBaseLane } from "./KnowledgeBaseLane";

const SKELETON_LANE_COUNT = 3;

function KnowledgeBaseStatTiles({ stats }: { stats: KnowledgeBaseStats }) {
	return (
		<>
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
		</>
	);
}

function IndexBlockerBanner({ blocker }: { blocker: IndexBlocker }) {
	if (blocker.unindexedCount === 0) return null;
	const { continueWith } = blocker;
	return (
		<div className="knowledge-base-blocker" role="status">
			<Info size={16} aria-hidden="true" />
			<p>
				{blocker.unindexedCount === 1
					? "1 knowledge base has no index."
					: `${blocker.unindexedCount} knowledge bases have no index.`}{" "}
				Experiments need one.
			</p>
			{continueWith && (
				<Button asChild variant="secondary">
					<Link
						to="/knowledge-bases/new"
						search={{ knowledgeBaseId: continueWith.id, step: "chunking" }}
					>
						Continue {displayNameOf(continueWith)}
					</Link>
				</Button>
			)}
		</div>
	);
}

function IndexHealthPanel({
	rows,
	isLoaded,
}: {
	rows: IndexHealthRow[];
	isLoaded: boolean;
}) {
	return (
		<Panel icon={Activity} title="Index health" titleId="index-health-title">
			{rows.length > 0 ? (
				<Table containerClassName="table-scroll-capped">
					<caption className="sr-only">
						Every index of every knowledge base
					</caption>
					<TableHeader>
						<TableRow>
							<TableHead scope="col" icon={Database}>
								Index
							</TableHead>
							<TableHead scope="col" icon={Layers}>
								Knowledge base
							</TableHead>
							<TableHead scope="col" icon={Scissors}>
								Chunker
							</TableHead>
							<TableHead scope="col" icon={Cpu}>
								Embedding model
							</TableHead>
							<TableHead scope="col" icon={LayoutGrid}>
								Records
							</TableHead>
							<TableHead scope="col" icon={Activity}>
								Status
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.map(({ knowledgeBase, index }) => (
							<TableRow key={`${knowledgeBase.id}/${index.index_id}`}>
								<TableHead scope="row">
									<code className="index-embedding">{index.index_id}</code>
									{index.is_default && (
										<>
											{" "}
											<span className="index-chip">default</span>
										</>
									)}
								</TableHead>
								<TableCell>{displayNameOf(knowledgeBase)}</TableCell>
								<TableCell>{chunkerLabelOf(index)}</TableCell>
								<TableCell>
									<code className="index-embedding">
										{index.embedding_model ?? "Server default"}
									</code>
								</TableCell>
								<TableCell className="metric-value">
									{formatInt(index.chunks)}
								</TableCell>
								<TableCell>
									<IndexStatusPill index={index} />
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			) : (
				<p className="mc-sub">
					{isLoaded ? "No index yet." : "Loading indexes."}
				</p>
			)}
		</Panel>
	);
}

export function KnowledgeBasesPage() {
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
			<PageHeader
				icon={Layers}
				title="Knowledge bases"
				titleId="knowledge-bases-title"
				description="Upload documents, split them into chunks and build a search index. Experiments search this index."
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
						Retry
					</Button>
				</Alert>
			)}
			{knowledgeBases.isSuccess && (
				<IndexBlockerBanner blocker={indexBlocker(knowledgeBaseList)} />
			)}

			<div aria-busy={!isCatalogLoaded}>
				<PanelGrid>
					{knowledgeBaseList.length > 0 && (
						<KnowledgeBaseStatTiles
							stats={knowledgeBaseStats(knowledgeBaseList)}
						/>
					)}
					{knowledgeBases.isPending &&
						placeholderKeys(SKELETON_LANE_COUNT).map((key) => (
							<span
								key={key}
								className="skeleton knowledge-base-panel-skeleton"
							/>
						))}
					{knowledgeBases.isSuccess && knowledgeBaseList.length === 0 && (
						<Panel icon={Layers} title="No knowledge base yet">
							<p className="mc-sub">
								Upload documents or import an OKF bundle to create the first
								one.
							</p>
						</Panel>
					)}
					{knowledgeBaseList.map((knowledgeBase) => (
						<KnowledgeBaseLane
							key={knowledgeBase.id}
							knowledgeBase={knowledgeBase}
							indexes={indexesOf(catalog, knowledgeBase.id)}
							loadError={catalog.loadErrorsByKnowledgeBase.get(
								knowledgeBase.id,
							)}
							isBuildFormOpen={buildFormFor === knowledgeBase.id}
							onOpenBuildForm={() => setBuildFormFor(knowledgeBase.id)}
							onCloseBuildForm={() => setBuildFormFor(null)}
							onDeleteIndex={removeIndex}
							onMakeDefaultIndex={promoteIndex}
						/>
					))}
					{knowledgeBaseList.length > 0 && (
						<IndexHealthPanel
							rows={indexHealthRows(knowledgeBaseList, catalog)}
							isLoaded={isCatalogLoaded}
						/>
					)}
				</PanelGrid>
			</div>
		</div>
	);
}
