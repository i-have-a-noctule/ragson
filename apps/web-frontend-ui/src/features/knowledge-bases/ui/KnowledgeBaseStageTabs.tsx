import { Link } from "@tanstack/react-router";
import {
	Check,
	ChevronRight,
	CircleAlert,
	LayoutGrid,
	type LucideIcon,
	PanelRightOpen,
	RefreshCw,
} from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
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
import { KnowledgeBaseStatePill } from "./KnowledgeBaseStatePill";

const STAGE_ICONS: Record<KnowledgeBaseStage, LucideIcon> = {
	ready: Check,
	in_progress: RefreshCw,
	attention: CircleAlert,
};

const STAGE_INTROS: Record<KnowledgeBaseStage, string> = {
	ready:
		"Experiments search the default index of these knowledge bases. Select an index to change it.",
	in_progress:
		"These knowledge bases have no index to search yet. Experiments can use them when the index is built.",
	attention:
		"A step failed on these knowledge bases. The reason is on the row; open the details to fix the step.",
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

const countOf = (value: number, noun: string) =>
	`${formatInt(value)} ${noun}${value === 1 ? "" : "s"}`;

type OpenKnowledgeBase = (knowledgeBaseId: string) => void;

function RowName({
	staged,
	tags,
	summary,
}: {
	staged: StagedKnowledgeBase;
	tags?: ReactNode;
	summary: string;
}) {
	const { knowledgeBase } = staged;
	return (
		<div className="role-row-name">
			<span className="role-row-title">
				<span className="mc-name">{displayNameOf(knowledgeBase)}</span>
				{knowledgeBase.origin === "built_in" && (
					<span className="tag">Built in</span>
				)}
				{tags}
			</span>
			<span className="mc-sub">{summary}</span>
		</div>
	);
}

function DetailsButton({
	staged,
	onOpenDetails,
}: {
	staged: StagedKnowledgeBase;
	onOpenDetails: OpenKnowledgeBase;
}) {
	return (
		<IconButton
			icon={PanelRightOpen}
			label={`Details of ${displayNameOf(staged.knowledgeBase)}`}
			onClick={() => onOpenDetails(staged.knowledgeBase.id)}
		/>
	);
}

function ReadyRow({
	staged,
	onOpenDetails,
	onOpenDefaultIndex,
}: {
	staged: StagedKnowledgeBase;
	onOpenDetails: OpenKnowledgeBase;
	onOpenDefaultIndex: OpenKnowledgeBase;
}) {
	const { knowledgeBase, indexes } = staged;
	const defaultIndex = indexes.find((index) => index.is_default);
	const name = displayNameOf(knowledgeBase);
	return (
		<li className="role-row">
			<RowName
				staged={staged}
				summary={`${countOf(knowledgeBase.documents, "document")} · ${countOf(knowledgeBase.chunks, "chunk")}`}
			/>
			<div className="role-row-controls">
				<button
					type="button"
					className="role-picker"
					data-empty={!defaultIndex || undefined}
					onClick={() => onOpenDefaultIndex(knowledgeBase.id)}
				>
					<span className="sr-only">
						Change the default index of {name}. Now:{" "}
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
				<DetailsButton staged={staged} onOpenDetails={onOpenDetails} />
			</div>
		</li>
	);
}

function InProgressRow({
	staged,
	onOpenDetails,
}: {
	staged: StagedKnowledgeBase;
	onOpenDetails: OpenKnowledgeBase;
}) {
	const { knowledgeBase, indexes } = staged;
	const building = indexes.find((index) => index.status === "building");
	const canContinue = !building && knowledgeBase.origin !== "built_in";
	const summary = building
		? `Building index ${building.index_id}`
		: knowledgeBase.origin === "built_in"
			? "No index yet. The backend builds the default one on startup."
			: "No index yet. Choose how to split the documents to build the first one.";
	return (
		<li className="role-row">
			<RowName
				staged={staged}
				tags={<KnowledgeBaseStatePill state={staged.state} />}
				summary={summary}
			/>
			<div className="role-row-controls">
				{canContinue && (
					<Button asChild variant="text">
						<Link
							to="/knowledge-bases/new"
							search={{ knowledgeBaseId: knowledgeBase.id, step: "chunking" }}
						>
							Continue setup
						</Link>
					</Button>
				)}
				<DetailsButton staged={staged} onOpenDetails={onOpenDetails} />
			</div>
			{building && (
				<div className="role-row-extra">
					<IndexBuildProgress progress={building.progress} />
				</div>
			)}
		</li>
	);
}

function AttentionRow({
	staged,
	onOpenDetails,
}: {
	staged: StagedKnowledgeBase;
	onOpenDetails: OpenKnowledgeBase;
}) {
	const { knowledgeBase, indexes } = staged;
	const reasons = attentionReasons(knowledgeBase, indexes);
	const failedStep = reasons.some((reason) => reason.stage === "sources")
		? "Ingestion failed"
		: "Index failed";
	return (
		<li className="role-row">
			<RowName
				staged={staged}
				tags={<span className="tag tag-unavailable">{failedStep}</span>}
				summary={countOf(knowledgeBase.documents, "document")}
			/>
			<div className="role-row-controls">
				<DetailsButton staged={staged} onOpenDetails={onOpenDetails} />
			</div>
			<div className="role-row-extra">
				{reasons.map((reason) => (
					<div key={reason.key} className="store-problem">
						<div className="row-problem">
							<CircleAlert aria-hidden="true" />
							<p>
								<span className="row-problem-text">{reason.summary}</span>
							</p>
						</div>
						<Collapsible className="store-problem-details">
							<CollapsibleTrigger>Show details</CollapsibleTrigger>
							<CollapsibleContent>
								<pre>{reason.detail}</pre>
							</CollapsibleContent>
						</Collapsible>
					</div>
				))}
			</div>
		</li>
	);
}

interface KnowledgeBaseStageTabsProps {
	groups: KnowledgeBasesByStage;
	stage: KnowledgeBaseStage;
	isLoadingIndexes: boolean;
	onStageChange: (stage: KnowledgeBaseStage) => void;
	onOpenDetails: OpenKnowledgeBase;
	onOpenDefaultIndex: OpenKnowledgeBase;
}

/** The Knowledge bases screen body: one underline tab per stage, like the roles on Models. */
export function KnowledgeBaseStageTabs({
	groups,
	stage,
	isLoadingIndexes,
	onStageChange,
	onOpenDetails,
	onOpenDefaultIndex,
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
							<>
								<p className="panel-intro">{STAGE_INTROS[tab]}</p>
								<ul className="role-rows">
									{items.map((staged) =>
										tab === "ready" ? (
											<ReadyRow
												key={staged.knowledgeBase.id}
												staged={staged}
												onOpenDetails={onOpenDetails}
												onOpenDefaultIndex={onOpenDefaultIndex}
											/>
										) : tab === "in_progress" ? (
											<InProgressRow
												key={staged.knowledgeBase.id}
												staged={staged}
												onOpenDetails={onOpenDetails}
											/>
										) : (
											<AttentionRow
												key={staged.knowledgeBase.id}
												staged={staged}
												onOpenDetails={onOpenDetails}
											/>
										),
									)}
								</ul>
							</>
						)}
					</TabsPrimitive.Content>
				);
			})}
		</TabsPrimitive.Root>
	);
}
