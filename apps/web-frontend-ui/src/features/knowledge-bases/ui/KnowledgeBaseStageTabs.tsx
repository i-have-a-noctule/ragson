import { Link } from "@tanstack/react-router";
import {
	Activity,
	ArrowRight,
	Check,
	ChevronRight,
	CircleAlert,
	FileText,
	Hash,
	Layers,
	LayoutGrid,
	type LucideIcon,
	Plus,
	RefreshCw,
	Trash2,
} from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import {
	DataTable,
	type DataTableColumn,
	DataTableRowLink,
} from "@/shared/ui/DataTable";
import { EmptyState } from "@/shared/ui/EmptyState";
import { chunkerLabelOf } from "../model/chunkers";
import { displayNameOf } from "../model/knowledge-base-details";
import {
	isKnowledgeBaseStage,
	KNOWLEDGE_BASE_STAGES,
	type KnowledgeBaseStage,
	type KnowledgeBasesByStage,
	STAGE_TITLES,
	type StagedKnowledgeBase,
} from "../model/knowledge-base-stages";
import { attentionReasons } from "../model/pipeline-stages";
import { IndexBuildProgress } from "./IndexBuildProgress";
import { KeyRejectedFix } from "./KeyRejectedFix";
import { KnowledgeBaseStatePill } from "./KnowledgeBaseStatePill";

const STAGE_ICONS: Record<KnowledgeBaseStage, LucideIcon> = {
	ready: Check,
	in_progress: RefreshCw,
	attention: CircleAlert,
};

const countOf = (value: number, noun: string) =>
	`${formatInt(value)} ${noun}${value === 1 ? "" : "s"}`;

const STAGE_INTROS: Record<KnowledgeBaseStage, string> = {
	ready: "Experiments search the default index. Select an index to change it.",
	in_progress:
		"No index to search yet. Experiments can use these when it is built.",
	attention: "A step failed. Each row shows why and how to fix it.",
};

const STAGE_EMPTY_NOTES: Record<KnowledgeBaseStage, [string, string]> = {
	ready: [
		"No knowledge base is ready to search",
		"A knowledge base shows here when its first index is built.",
	],
	in_progress: [
		"Nothing is in progress",
		"Index builds and unfinished setups show here.",
	],
	attention: [
		"Nothing needs attention",
		"A failed ingestion or index build shows here with its reason.",
	],
};

type OpenKnowledgeBase = (knowledgeBaseId: string) => void;

const isDeletable = (staged: StagedKnowledgeBase) =>
	staged.knowledgeBase.origin !== "built_in";

function NameCell({
	staged,
	stage,
	tag,
}: {
	staged: StagedKnowledgeBase;
	stage: KnowledgeBaseStage;
	tag?: ReactNode;
}) {
	const { knowledgeBase } = staged;
	return (
		<span className="data-table-name">
			<DataTableRowLink
				to="/knowledge-bases/$knowledgeBaseId"
				params={{ knowledgeBaseId: knowledgeBase.id }}
				search={{ stage }}
			>
				{displayNameOf(knowledgeBase)}
			</DataTableRowLink>
			{knowledgeBase.origin === "built_in" && (
				<span className="tag">Built in</span>
			)}
			{tag}
		</span>
	);
}

function DefaultIndexPicker({
	staged,
	onOpenDefaultIndex,
}: {
	staged: StagedKnowledgeBase;
	onOpenDefaultIndex: OpenKnowledgeBase;
}) {
	const { knowledgeBase, indexes } = staged;
	const defaultIndex = indexes.find((index) => index.is_default);
	return (
		<button
			type="button"
			className="role-picker"
			data-empty={!defaultIndex || undefined}
			onClick={() => onOpenDefaultIndex(knowledgeBase.id)}
		>
			<span className="sr-only">
				Change the default index of {displayNameOf(knowledgeBase)}. Now:{" "}
			</span>
			<LayoutGrid className="role-picker-icon" aria-hidden="true" />
			{defaultIndex ? (
				<>
					<span className="role-picker-model mc-mono">
						{defaultIndex.index_id}
					</span>
					<span className="mc-sub">{chunkerLabelOf(defaultIndex)}</span>
				</>
			) : (
				<span className="role-picker-model">No default index</span>
			)}
			<ChevronRight className="role-picker-chevron" aria-hidden="true" />
		</button>
	);
}

function ProgressCell({ staged }: { staged: StagedKnowledgeBase }) {
	const { knowledgeBase, indexes } = staged;
	const building = indexes.find((index) => index.status === "building");
	if (building)
		return (
			<span className="data-table-progress">
				<span className="data-table-meta">
					Building index {building.index_id}
				</span>
				<IndexBuildProgress progress={building.progress} />
			</span>
		);
	return (
		<span className="data-table-muted">
			{knowledgeBase.origin === "built_in"
				? "No index yet. The backend builds the default one on startup."
				: "No index yet. Choose how to split the documents."}
		</span>
	);
}

function ProblemCell({ staged }: { staged: StagedKnowledgeBase }) {
	const reasons = attentionReasons(staged.knowledgeBase, staged.indexes);
	return (
		<span className="data-table-problems">
			{reasons.map((reason) => (
				<span key={reason.key} className="store-problem">
					<span className="row-problem">
						<CircleAlert aria-hidden="true" />
						<span className="row-problem-text">{reason.summary}</span>
					</span>
					{reason.isKeyRejected && <KeyRejectedFix />}
					<Collapsible className="store-problem-details">
						<CollapsibleTrigger>Show details</CollapsibleTrigger>
						<CollapsibleContent>
							<pre>{reason.detail}</pre>
						</CollapsibleContent>
					</Collapsible>
				</span>
			))}
		</span>
	);
}

const failedStepOf = (staged: StagedKnowledgeBase) =>
	attentionReasons(staged.knowledgeBase, staged.indexes).some(
		(reason) => reason.stage === "sources",
	)
		? "Ingestion failed"
		: "Index failed";

const numberColumn = (
	id: string,
	header: string,
	icon: LucideIcon,
	countOf: (staged: StagedKnowledgeBase) => number,
): DataTableColumn<StagedKnowledgeBase> => ({
	id,
	header,
	icon,
	align: "end",
	sortValue: countOf,
	cell: (staged) => (
		<span className="data-table-number">{formatInt(countOf(staged))}</span>
	),
});

function columnsOf(
	stage: KnowledgeBaseStage,
	onOpenDefaultIndex: OpenKnowledgeBase,
): DataTableColumn<StagedKnowledgeBase>[] {
	const name: DataTableColumn<StagedKnowledgeBase> = {
		id: "name",
		header: "Knowledge base",
		icon: Layers,
		sortValue: (staged) => displayNameOf(staged.knowledgeBase),
		cell: (staged) => (
			<NameCell
				staged={staged}
				stage={stage}
				tag={
					stage === "in_progress" ? (
						<KnowledgeBaseStatePill state={staged.state} />
					) : stage === "attention" ? (
						<span className="tag tag-unavailable">{failedStepOf(staged)}</span>
					) : undefined
				}
			/>
		),
	};
	const documents = numberColumn(
		"documents",
		"Documents",
		FileText,
		(staged) => staged.knowledgeBase.documents,
	);
	if (stage === "ready")
		return [
			name,
			documents,
			numberColumn(
				"chunks",
				"Chunks",
				Hash,
				(staged) => staged.knowledgeBase.chunks,
			),
			numberColumn(
				"indexes",
				"Indexes",
				LayoutGrid,
				(staged) => staged.indexes.length,
			),
			{
				id: "default-index",
				header: "Default index",
				icon: LayoutGrid,
				sortValue: (staged) =>
					staged.indexes.find((index) => index.is_default)?.index_id ?? null,
				cell: (staged) => (
					<DefaultIndexPicker
						staged={staged}
						onOpenDefaultIndex={onOpenDefaultIndex}
					/>
				),
			},
		];
	if (stage === "in_progress")
		return [
			name,
			documents,
			{
				id: "progress",
				header: "Progress",
				icon: Activity,
				cell: (staged) => <ProgressCell staged={staged} />,
			},
		];
	return [
		name,
		documents,
		{
			id: "problem",
			header: "Problem",
			icon: CircleAlert,
			cell: (staged) => <ProblemCell staged={staged} />,
		},
	];
}

function BuildIndex({ staged }: { staged: StagedKnowledgeBase }) {
	return (
		<Button asChild variant="text">
			<Link
				to="/knowledge-bases/new-index"
				search={{ knowledgeBaseId: staged.knowledgeBase.id }}
			>
				<Plus size={14} aria-hidden="true" />
				Build index
			</Link>
		</Button>
	);
}

function ContinueSetup({ staged }: { staged: StagedKnowledgeBase }) {
	const { knowledgeBase, indexes } = staged;
	const isBuilding = indexes.some((index) => index.status === "building");
	if (isBuilding || knowledgeBase.origin === "built_in") return null;
	return (
		<Button asChild variant="text">
			<Link
				to="/knowledge-bases/new"
				search={{ knowledgeBaseId: knowledgeBase.id, step: "chunking" }}
			>
				Continue setup
				<ArrowRight size={14} aria-hidden="true" />
			</Link>
		</Button>
	);
}

interface KnowledgeBaseStageTabsProps {
	groups: KnowledgeBasesByStage;
	stage: KnowledgeBaseStage;
	isLoadingIndexes: boolean;
	onStageChange: (stage: KnowledgeBaseStage) => void;
	onOpenDefaultIndex: OpenKnowledgeBase;
	onDelete: (knowledgeBaseIds: string[]) => Promise<void>;
}

/** The Knowledge bases screen body: one underline tab per stage, like the roles on Models. */
export function KnowledgeBaseStageTabs({
	groups,
	stage,
	isLoadingIndexes,
	onStageChange,
	onOpenDefaultIndex,
	onDelete,
}: KnowledgeBaseStageTabsProps) {
	const attentionCount = groups.attention.length;
	return (
		<TabsPrimitive.Root
			value={stage}
			onValueChange={(value) => {
				if (isKnowledgeBaseStage(value)) onStageChange(value);
			}}
			className="models-tabs"
		>
			<TabsPrimitive.List
				className="view-tabs view-tabs-line"
				aria-label="Knowledge bases by stage"
			>
				{KNOWLEDGE_BASE_STAGES.map((tab) => {
					const Icon = STAGE_ICONS[tab];
					return (
						<TabsPrimitive.Trigger key={tab} value={tab} className="view-tab">
							<Icon size={14} aria-hidden="true" />
							{STAGE_TITLES[tab]}
							<span className="view-tab-count">{groups[tab].length}</span>
							{tab === "attention" && attentionCount > 0 && (
								<span
									className="status-light"
									data-state="failing"
									aria-hidden="true"
								/>
							)}
						</TabsPrimitive.Trigger>
					);
				})}
			</TabsPrimitive.List>
			{KNOWLEDGE_BASE_STAGES.map((tab) => {
				const items = groups[tab];
				const [emptyTitle, emptyNote] = STAGE_EMPTY_NOTES[tab];
				return (
					<TabsPrimitive.Content
						key={tab}
						value={tab}
						className="models-tab role-tab-body"
						aria-busy={isLoadingIndexes}
					>
						{items.length === 0 ? (
							<EmptyState icon={STAGE_ICONS[tab]} title={emptyTitle}>
								{emptyNote}
							</EmptyState>
						) : (
							<DataTable
								label={STAGE_TITLES[tab]}
								columns={columnsOf(tab, onOpenDefaultIndex)}
								rows={items}
								rowKey={(staged) => staged.knowledgeBase.id}
								rowLabel={(staged) => displayNameOf(staged.knowledgeBase)}
								status="success"
								empty={null}
								initialSort={{ columnId: "name", direction: "ascending" }}
								toolbar={<span>{STAGE_INTROS[tab]}</span>}
								summary={countOf(items.length, "knowledge base")}
								rowActions={(staged) => (
									<span className="data-table-row-actions">
										{tab === "ready" && <BuildIndex staged={staged} />}
										{tab === "in_progress" && <ContinueSetup staged={staged} />}
										{isDeletable(staged) && (
											<ConfirmButton
												icon={Trash2}
												variant="text"
												tone="danger"
												label={`Delete ${displayNameOf(staged.knowledgeBase)}`}
												confirmLabel="Delete for good"
												confirmNote="Removes its documents, every index, the graph and its test set links."
												onConfirm={() => onDelete([staged.knowledgeBase.id])}
											/>
										)}
									</span>
								)}
								selection={{
									isSelectable: isDeletable,
									unselectableReason:
										"Built-in knowledge bases cannot be deleted.",
									actions: (selected, clear) => (
										<ConfirmButton
											variant="quiet"
											tone="danger"
											labelIcon={Trash2}
											label={`Delete ${formatInt(selected.length)}`}
											confirmLabel={`Delete ${formatInt(selected.length)} for good`}
											confirmNote="Removes their documents, every index, the graph and their test set links."
											onConfirm={async () => {
												await onDelete(
													selected.map((staged) => staged.knowledgeBase.id),
												);
												clear();
											}}
										/>
									),
								}}
							/>
						)}
					</TabsPrimitive.Content>
				);
			})}
		</TabsPrimitive.Root>
	);
}
