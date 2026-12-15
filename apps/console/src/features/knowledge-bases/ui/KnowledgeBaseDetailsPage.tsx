import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Tabs as TabsPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { BenchmarkTag } from "@/shared/ui/BenchmarkTag";
import { Button } from "@/shared/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { DemoTag } from "@/shared/ui/DemoTag";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
	DatabaseIcon,
	DocumentIcon,
	FolderOpenIcon,
	type IconComponent,
	LayersIcon,
	LayoutGridIcon,
	PlayIcon,
	TagIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import {
	useDeleteIndexes,
	useMakeDefaultIndex,
} from "../api/knowledge-base-mutations";
import {
	indexesOfEveryEmbeddingModelQueryOptions,
	useKnowledgeBases,
} from "../api/knowledge-base-queries";
import { indexReferenceOf, indexRowKey } from "../model/index-catalog";
import {
	DEFAULT_KNOWLEDGE_BASE_DETAIL_TAB,
	isKnowledgeBaseDetailTab,
	KNOWLEDGE_BASE_DETAIL_TAB_TITLES,
	KNOWLEDGE_BASE_DETAIL_TABS,
	type KnowledgeBaseDetailsSearch,
	type KnowledgeBaseDetailTab,
	tabOfStage,
} from "../model/knowledge-base-detail-tabs";
import {
	displayNameOf,
	showsIdBesideName,
} from "../model/knowledge-base-details";
import { isBenchmark } from "../model/knowledge-base-stages";
import type {
	IndexInfo,
	KnowledgeBaseInfo,
} from "../model/knowledge-base-types";
import { attentionReasons, knowledgeBaseState } from "../model/pipeline-stages";
import { KeyRejectedFix } from "./KeyRejectedFix";
import { KnowledgeBaseDetailsTab } from "./KnowledgeBaseDetailsTab";
import { KnowledgeBaseFilesTab } from "./KnowledgeBaseFilesTab";
import { KnowledgeBaseIndexesTab } from "./KnowledgeBaseIndexesTab";
import { KnowledgeBaseStatePill } from "./KnowledgeBaseStatePill";

const TAB_ICONS: Record<KnowledgeBaseDetailTab, IconComponent> = {
	files: FolderOpenIcon,
	indexes: DatabaseIcon,
	details: TagIcon,
};

interface KnowledgeBaseDetailsPageProps {
	knowledgeBaseId: string;
	search: KnowledgeBaseDetailsSearch;
	attribution?: ReactNode;
}

function AttentionReasons({
	knowledgeBase,
	indexes,
	activeTab,
	onShowTab,
}: {
	knowledgeBase: KnowledgeBaseInfo;
	indexes: IndexInfo[];
	activeTab: KnowledgeBaseDetailTab;
	onShowTab: (tab: KnowledgeBaseDetailTab) => void;
}) {
	const reasons = attentionReasons(knowledgeBase, indexes);
	if (reasons.length === 0) return null;
	return (
		<Alert announces={false}>
			{reasons.map((reason) => {
				const tab = tabOfStage(reason.stage);
				const TabIcon = TAB_ICONS[tab];
				return (
					<div key={reason.key} className="attention-reason">
						<p>{reason.summary}</p>
						{reason.isKeyRejected ? (
							<KeyRejectedFix />
						) : (
							tab !== activeTab && (
								<Button
									type="button"
									variant="text"
									onClick={() => onShowTab(tab)}
								>
									<TabIcon size={14} aria-hidden="true" />
									Open {KNOWLEDGE_BASE_DETAIL_TAB_TITLES[tab]}
								</Button>
							)
						)}
						<Collapsible className="store-problem-details">
							<CollapsibleTrigger>Show details</CollapsibleTrigger>
							<CollapsibleContent>
								<pre>{reason.detail}</pre>
							</CollapsibleContent>
						</Collapsible>
					</div>
				);
			})}
		</Alert>
	);
}

/** Level 2 of the Knowledge bases section: one knowledge base, in three tabs (Files, Indexes, Details). */
export function KnowledgeBaseDetailsPage({
	knowledgeBaseId,
	search,
	attribution,
}: KnowledgeBaseDetailsPageProps) {
	const navigate = useNavigate();
	const knowledgeBases = useKnowledgeBases();
	const indexes = useQuery(
		indexesOfEveryEmbeddingModelQueryOptions(knowledgeBaseId),
	);
	const deleteIndexes = useDeleteIndexes();
	const makeDefaultIndex = useMakeDefaultIndex();
	const knowledgeBase = knowledgeBases.data?.find(
		(each) => each.id === knowledgeBaseId,
	);
	const sectionSearch = { status: search.status, origin: search.origin };
	const activeTab = search.tab ?? DEFAULT_KNOWLEDGE_BASE_DETAIL_TAB;
	const indexList = indexes.data ?? [];
	const isReady =
		knowledgeBase !== undefined &&
		indexes.isSuccess &&
		knowledgeBaseState(knowledgeBase, indexList) === "ready";

	const showTab = (tab: KnowledgeBaseDetailTab) =>
		void navigate({
			to: "/knowledge-bases/$knowledgeBaseId",
			params: { knowledgeBaseId },
			search: {
				status: search.status,
				tab: tab === DEFAULT_KNOWLEDGE_BASE_DETAIL_TAB ? undefined : tab,
			},
			replace: true,
		});

	// A partial failure reaches the Indexes tab as an error, which shows it in its notice.
	const removeIndexes = async (removed: IndexInfo[]) => {
		const outcome = await deleteIndexes.mutateAsync({
			knowledgeBaseId,
			indexes: removed.map(indexReferenceOf),
		});
		const failure = batchFailureMessage(
			outcome,
			(recordId) =>
				removed.find((index) => indexRowKey(index) === recordId)?.index_id ??
				recordId,
		);
		if (failure) throw new Error(failure);
	};

	const promoteIndex = (index: IndexInfo) =>
		makeDefaultIndex.mutateAsync(index);

	return (
		<div className="workspace-section">
			<div className="history-detail" aria-busy={knowledgeBases.isPending}>
				<BackLink
					to="/knowledge-bases"
					search={sectionSearch}
					label="Knowledge bases"
				/>
				<PageHeader
					icon={LayersIcon}
					title={
						<>
							{knowledgeBase ? displayNameOf(knowledgeBase) : knowledgeBaseId}{" "}
							{knowledgeBase && isBenchmark(knowledgeBase) && <BenchmarkTag />}
							<DemoTag recordId={knowledgeBaseId} />
						</>
					}
					titleId="knowledge-base-details-title"
					actions={
						isReady &&
						knowledgeBase && (
							<Button asChild variant="secondary">
								<Link
									to="/experiments/new"
									search={{ knowledgeBaseId: knowledgeBase.id }}
								>
									<PlayIcon size={14} aria-hidden="true" />
									Run experiment
								</Link>
							</Button>
						)
					}
					description={
						knowledgeBase && (
							<span className="knowledge-base-header-facts">
								{!indexes.isPending && (
									<KnowledgeBaseStatePill
										state={knowledgeBaseState(knowledgeBase, indexList)}
									/>
								)}
								{showsIdBesideName(knowledgeBase) && (
									<code className="knowledge-base-id">{knowledgeBase.id}</code>
								)}
								{knowledgeBase.description && (
									<span>{knowledgeBase.description}</span>
								)}
							</span>
						)
					}
				/>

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
				{knowledgeBases.isPending && (
					<Loader label="Loading the knowledge base" />
				)}
				{knowledgeBases.isSuccess && !knowledgeBase && (
					<EmptyState
						icon={LayersIcon}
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
				{knowledgeBase && (
					<>
						<StatTiles
							label={`Totals of ${knowledgeBase.id}`}
							isLoading={indexes.isPending}
						>
							<StatTile
								icon={DocumentIcon}
								label="Documents"
								value={formatInt(knowledgeBase.documents)}
							/>
							<StatTile
								icon={LayoutGridIcon}
								label="Chunks"
								value={formatInt(knowledgeBase.chunks)}
							/>
							{indexes.isSuccess && (
								<StatTile
									icon={DatabaseIcon}
									label="Indexes"
									value={formatInt(indexList.length)}
								/>
							)}
						</StatTiles>

						{indexes.isSuccess && (
							<AttentionReasons
								knowledgeBase={knowledgeBase}
								indexes={indexList}
								activeTab={activeTab}
								onShowTab={showTab}
							/>
						)}

						<TabsPrimitive.Root
							value={activeTab}
							onValueChange={(value) => {
								if (isKnowledgeBaseDetailTab(value)) showTab(value);
							}}
							className="models-tabs"
						>
							<TabsPrimitive.List
								className="view-tabs view-tabs-line"
								aria-label="Knowledge base views"
							>
								{KNOWLEDGE_BASE_DETAIL_TABS.map((tab) => {
									const Icon = TAB_ICONS[tab];
									return (
										<TabsPrimitive.Trigger
											key={tab}
											value={tab}
											className="view-tab"
										>
											<Icon size={14} aria-hidden="true" />
											{KNOWLEDGE_BASE_DETAIL_TAB_TITLES[tab]}
											{tab === "indexes" && indexes.isSuccess && (
												<span className="view-tab-count">
													{formatInt(indexList.length)}
												</span>
											)}
										</TabsPrimitive.Trigger>
									);
								})}
							</TabsPrimitive.List>
							<TabsPrimitive.Content
								value="files"
								className="models-tab role-tab-body"
							>
								<KnowledgeBaseFilesTab
									knowledgeBase={knowledgeBase}
									attribution={attribution}
								/>
							</TabsPrimitive.Content>
							<TabsPrimitive.Content
								value="indexes"
								className="models-tab role-tab-body"
							>
								{indexes.isPending ? (
									<Loader label="Loading the knowledge base" />
								) : (
									<KnowledgeBaseIndexesTab
										knowledgeBase={knowledgeBase}
										indexes={indexList}
										loadError={
											indexes.isError
												? messageOf(indexes.error, "Could not load indexes.")
												: undefined
										}
										onDeleteIndexes={removeIndexes}
										onMakeDefaultIndex={promoteIndex}
									/>
								)}
							</TabsPrimitive.Content>
							<TabsPrimitive.Content
								value="details"
								className="models-tab role-tab-body"
							>
								<KnowledgeBaseDetailsTab
									knowledgeBase={knowledgeBase}
									onDeleted={() =>
										void navigate({
											to: "/knowledge-bases",
											search: sectionSearch,
										})
									}
								/>
							</TabsPrimitive.Content>
						</TabsPrimitive.Root>
					</>
				)}
			</div>
		</div>
	);
}
