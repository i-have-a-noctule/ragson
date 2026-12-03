import { Link } from "@tanstack/react-router";
import {
	Box,
	ChevronRight,
	Database,
	Layers,
	type LucideIcon,
	PenLine,
	Sparkles,
} from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import {
	displayNameOf,
	type KnowledgeBaseInfo,
} from "@/features/knowledge-bases";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Section } from "@/shared/ui/Section";
import { NO_KNOWLEDGE_BASE_LABEL } from "../model/dataset-knowledge-bases";
import {
	countOfSource,
	DATASET_TAB_TITLES,
	DATASET_TABS,
	type DatasetTab,
	datasetsOfTab,
	isDatasetTab,
	knowledgeBaseLinkOf,
	knowledgeBasesWithoutDataset,
} from "../model/dataset-tabs";
import type { DatasetSummary } from "../model/dataset-types";
import { DatasetSourceTag } from "./DatasetSourceTag";

const TAB_ICONS: Record<DatasetTab, LucideIcon> = {
	all: Database,
	generated: Sparkles,
	user: PenLine,
	seed: Box,
};

const caseCountLabel = (count: number) =>
	`${formatInt(count)} ${count === 1 ? "case" : "cases"}`;

interface DatasetRowProps {
	dataset: DatasetSummary;
	knowledgeBases: KnowledgeBaseInfo[];
	showsSource: boolean;
	onChooseKnowledgeBase: (datasetId: string) => void;
}

function DatasetRow({
	dataset,
	knowledgeBases,
	showsSource,
	onChooseKnowledgeBase,
}: DatasetRowProps) {
	const link = knowledgeBaseLinkOf(
		dataset,
		knowledgeBases.map((knowledgeBase) => knowledgeBase.id),
	);
	const knowledgeBase = knowledgeBases.find(
		(candidate) => candidate.id === link.knowledgeBaseId,
	);
	const knowledgeBaseLabel = knowledgeBase
		? displayNameOf(knowledgeBase)
		: link.knowledgeBaseId
			? `${link.knowledgeBaseId}, not on this server`
			: NO_KNOWLEDGE_BASE_LABEL;
	const canRun = knowledgeBase?.ingested === true;
	return (
		<li className="role-row">
			<div className="role-row-name">
				<span className="role-row-title">
					<Link
						className="mc-name dataset-row-link"
						to="/datasets/$datasetId"
						params={{ datasetId: dataset.dataset_id }}
					>
						{dataset.name}
					</Link>
					{showsSource && <DatasetSourceTag source={dataset.source} />}
					{knowledgeBase && !knowledgeBase.ingested && (
						<span className="tag tag-unavailable">No index</span>
					)}
				</span>
				<span className="mc-sub dataset-row-summary">
					{caseCountLabel(dataset.case_count)} ·{" "}
					{dataset.description ||
						`Updated ${formatDateTime(dataset.updated_at)}`}
				</span>
			</div>
			<div className="role-row-controls">
				{canRun && knowledgeBase && (
					<Button asChild variant="text">
						<Link
							to="/experiments/new"
							search={{
								knowledgeBaseId: knowledgeBase.id,
								datasetId: dataset.dataset_id,
							}}
						>
							Run experiment
						</Link>
					</Button>
				)}
				<button
					type="button"
					className="role-picker"
					data-empty={!link.isListed || undefined}
					onClick={() => onChooseKnowledgeBase(dataset.dataset_id)}
				>
					<span className="sr-only">
						Change the knowledge base of {dataset.name}. Now:{" "}
					</span>
					<Layers className="role-picker-icon" aria-hidden="true" />
					<span className="role-picker-model">{knowledgeBaseLabel}</span>
					{link.otherCount > 0 && (
						<span className="mc-sub">+{link.otherCount}</span>
					)}
					<ChevronRight className="role-picker-chevron" aria-hidden="true" />
				</button>
			</div>
		</li>
	);
}

function KnowledgeBasesWithoutDataset({
	knowledgeBases,
}: {
	knowledgeBases: KnowledgeBaseInfo[];
}) {
	if (knowledgeBases.length === 0) return null;
	return (
		<Section
			icon={Layers}
			title="Knowledge bases without a dataset"
			titleId="knowledge-bases-without-dataset-title"
		>
			<p className="panel-intro">
				Experiments cannot run on these knowledge bases until one has a dataset.
			</p>
			<ul className="role-rows">
				{knowledgeBases.map((knowledgeBase) => (
					<li key={knowledgeBase.id} className="role-row">
						<div className="role-row-name">
							<span className="mc-name">{displayNameOf(knowledgeBase)}</span>
							<span className="mc-sub">
								{formatInt(knowledgeBase.documents)} documents
							</span>
						</div>
						<div className="role-row-controls">
							<Button asChild variant="text">
								<Link
									to="/datasets/generate"
									search={{ knowledgeBaseId: knowledgeBase.id }}
								>
									Generate dataset
								</Link>
							</Button>
						</div>
					</li>
				))}
			</ul>
		</Section>
	);
}

interface DatasetSourceTabsProps {
	datasets: DatasetSummary[];
	knowledgeBases: KnowledgeBaseInfo[];
	tab: DatasetTab;
	onTabChange: (tab: DatasetTab) => void;
	onChooseKnowledgeBase: (datasetId: string) => void;
}

/** The Datasets screen body: one underline tab per source, a knowledge base picker on each row. */
export function DatasetSourceTabs({
	datasets,
	knowledgeBases,
	tab,
	onTabChange,
	onChooseKnowledgeBase,
}: DatasetSourceTabsProps) {
	const withoutDataset = knowledgeBasesWithoutDataset(
		knowledgeBases.map((knowledgeBase) => knowledgeBase.id),
		datasets,
	);
	return (
		<TabsPrimitive.Root
			value={tab}
			onValueChange={(value) => {
				if (isDatasetTab(value)) onTabChange(value);
			}}
			className="models-tabs"
		>
			<TabsPrimitive.List
				className="view-tabs view-tabs-line"
				aria-label="Datasets by source"
			>
				{DATASET_TABS.map((source) => {
					const Icon = TAB_ICONS[source];
					return (
						<TabsPrimitive.Trigger
							key={source}
							value={source}
							className="view-tab"
						>
							<Icon size={14} aria-hidden="true" />
							{DATASET_TAB_TITLES[source]}
							<span className="view-tab-count">
								{source === "all"
									? datasets.length
									: countOfSource(datasets, source)}
							</span>
						</TabsPrimitive.Trigger>
					);
				})}
			</TabsPrimitive.List>
			{DATASET_TABS.map((source) => {
				const shown = datasetsOfTab(datasets, source);
				return (
					<TabsPrimitive.Content
						key={source}
						value={source}
						className="models-tab role-tab-body"
					>
						{shown.length === 0 ? (
							<EmptyState
								icon={TAB_ICONS[source]}
								title={`No dataset in ${DATASET_TAB_TITLES[source]}`}
							>
								Make a dataset with New dataset: generate it with an agent,
								import a CSV, or write the cases by hand.
							</EmptyState>
						) : (
							<>
								<p className="panel-intro">
									Each dataset asks its questions about one knowledge base.
									Select the knowledge base to change it.
								</p>
								<ul className="role-rows">
									{shown.map((dataset) => (
										<DatasetRow
											key={dataset.dataset_id}
											dataset={dataset}
											knowledgeBases={knowledgeBases}
											showsSource={source === "all"}
											onChooseKnowledgeBase={onChooseKnowledgeBase}
										/>
									))}
								</ul>
							</>
						)}
						{source === "all" && (
							<KnowledgeBasesWithoutDataset
								knowledgeBases={knowledgeBases.filter((knowledgeBase) =>
									withoutDataset.includes(knowledgeBase.id),
								)}
							/>
						)}
					</TabsPrimitive.Content>
				);
			})}
		</TabsPrimitive.Root>
	);
}
