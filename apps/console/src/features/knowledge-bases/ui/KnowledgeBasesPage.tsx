import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { benchmarksQueryOptions } from "@/features/benchmarks";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	AlertIcon,
	DocumentIcon,
	LayersIcon,
	LayoutGridIcon,
	PlusIcon,
} from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/PageHeader";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { useDeleteKnowledgeBases } from "../api/knowledge-base-draft-mutations";
import { useMakeDefaultIndex } from "../api/knowledge-base-mutations";
import {
	useIndexCatalog,
	useKnowledgeBases,
} from "../api/knowledge-base-queries";
import { displayNameOf } from "../model/knowledge-base-details";
import { offeredBenchmarks } from "../model/knowledge-base-rows";
import {
	type KnowledgeBasesSearch,
	stagedKnowledgeBases,
} from "../model/knowledge-base-stages";
import {
	type KnowledgeBaseStats,
	knowledgeBaseStats,
} from "../model/knowledge-base-stats";
import type { IndexInfo } from "../model/knowledge-base-types";
import { DefaultIndexChooser } from "./DefaultIndexChooser";
import { KnowledgeBaseTable } from "./KnowledgeBaseTable";

function KnowledgeBaseStatTiles({ stats }: { stats: KnowledgeBaseStats }) {
	return (
		<StatTiles label="Knowledge base totals">
			<StatTile
				icon={LayersIcon}
				label="Knowledge bases"
				value={stats.total}
				note={`${stats.indexed} indexed`}
			/>
			<StatTile
				icon={DocumentIcon}
				label="Documents"
				value={formatInt(stats.documents)}
			/>
			<StatTile
				icon={LayoutGridIcon}
				label="Chunks"
				value={formatInt(stats.chunks)}
			/>
			<StatTile
				icon={AlertIcon}
				label="Failed to index"
				value={stats.failed}
				tone={stats.failed > 0 ? "alert" : undefined}
			/>
		</StatTiles>
	);
}

export function KnowledgeBasesPage({
	search,
}: {
	search: KnowledgeBasesSearch;
}) {
	const navigate = useNavigate();
	const knowledgeBases = useKnowledgeBases();
	const knowledgeBaseList = knowledgeBases.data ?? [];
	const { catalog, isLoaded: isCatalogLoaded } = useIndexCatalog(
		knowledgeBases.data?.map((knowledgeBase) => knowledgeBase.id),
	);
	const makeDefaultIndex = useMakeDefaultIndex();
	const deleteKnowledgeBases = useDeleteKnowledgeBases();
	const [deleteFailure, setDeleteFailure] = useState<string | null>(null);

	const everyStaged = stagedKnowledgeBases(knowledgeBaseList, catalog);
	const benchmarks = useQuery(benchmarksQueryOptions());
	const offers = offeredBenchmarks(
		benchmarks.data,
		knowledgeBaseList.map((knowledgeBase) => knowledgeBase.id),
	);
	const choosingIndexFor = everyStaged.find(
		(staged) => staged.knowledgeBase.id === search.defaultIndex,
	);
	const show = (next: KnowledgeBasesSearch) =>
		void navigate({
			to: "/knowledge-bases",
			search: { status: search.status, origin: search.origin, ...next },
			resetScroll: false,
		});
	// Until the indexes load, every knowledge base would read as not indexed, so the table waits.
	const tableStatus =
		knowledgeBases.isPending || (!isCatalogLoaded && !knowledgeBases.isError)
			? "pending"
			: knowledgeBases.isError
				? "error"
				: "success";

	const removeKnowledgeBases = async (knowledgeBaseIds: string[]) => {
		setDeleteFailure(null);
		try {
			const outcome = await deleteKnowledgeBases.mutateAsync(knowledgeBaseIds);
			setDeleteFailure(
				batchFailureMessage(outcome, (knowledgeBaseId) => {
					const knowledgeBase = knowledgeBaseList.find(
						(candidate) => candidate.id === knowledgeBaseId,
					);
					return knowledgeBase ? displayNameOf(knowledgeBase) : knowledgeBaseId;
				}),
			);
		} catch (error) {
			setDeleteFailure(
				messageOf(error, "The knowledge bases could not be deleted."),
			);
		}
	};

	const promoteIndex = (index: IndexInfo) =>
		makeDefaultIndex.mutateAsync(index);

	return (
		<div className="workspace-section">
			<PageHeader
				icon={LayersIcon}
				title="Knowledge bases"
				titleId="knowledge-bases-title"
				description="The documents that experiments search. Upload them, then build a search index."
				actions={
					<Button asChild variant="primary">
						<Link to="/knowledge-bases/new">
							<PlusIcon size={14} aria-hidden="true" />
							New knowledge base
						</Link>
					</Button>
				}
			/>
			{knowledgeBaseList.length > 0 && (
				<KnowledgeBaseStatTiles stats={knowledgeBaseStats(knowledgeBaseList)} />
			)}
			{deleteFailure && <Alert>{deleteFailure}</Alert>}
			<KnowledgeBaseTable
				staged={everyStaged}
				benchmarks={benchmarks.data ?? []}
				offers={offers}
				tableStatus={tableStatus}
				errorMessage={
					knowledgeBases.isError
						? messageOf(knowledgeBases.error, "Could not load knowledge bases.")
						: undefined
				}
				onRetry={() => void knowledgeBases.refetch()}
				filters={{ status: search.status, origin: search.origin }}
				onFiltersChange={(filters) => show(filters)}
				onOpenDefaultIndex={(knowledgeBaseId) =>
					show({ defaultIndex: knowledgeBaseId })
				}
				onDelete={removeKnowledgeBases}
			/>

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
					/>
				)}
			</SideDrawer>
		</div>
	);
}
