import { Link } from "@tanstack/react-router";
import {
	Box,
	ChevronRight,
	Clock,
	Database,
	FileText,
	Hash,
	Layers,
	type LucideIcon,
	PenLine,
	Play,
	Sparkles,
	Trash2,
} from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { useState } from "react";
import {
	displayNameOf,
	type KnowledgeBaseInfo,
} from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	DataTable,
	type DataTableColumn,
	DataTableRowLink,
} from "@/shared/ui/DataTable";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Section } from "@/shared/ui/Section";
import { useDeleteDatasets } from "../api/dataset-mutations";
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

const DATASET_DELETE_CONFIRMATION = "Delete for good";

function KnowledgeBasePicker({
	dataset,
	knowledgeBases,
	onChooseKnowledgeBase,
}: {
	dataset: DatasetSummary;
	knowledgeBases: KnowledgeBaseInfo[];
	onChooseKnowledgeBase: (datasetId: string) => void;
}) {
	const link = knowledgeBaseLinkOf(
		dataset,
		knowledgeBases.map((knowledgeBase) => knowledgeBase.id),
	);
	const knowledgeBase = knowledgeBases.find(
		(candidate) => candidate.id === link.knowledgeBaseId,
	);
	return (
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
			<span className="role-picker-model">
				{knowledgeBaseLabelOf(dataset, knowledgeBases)}
			</span>
			{knowledgeBase && !knowledgeBase.ingested && (
				<span className="role-picker-problem">No index</span>
			)}
			{link.otherCount > 0 && (
				<span className="mc-sub">+{link.otherCount}</span>
			)}
			<ChevronRight className="role-picker-chevron" aria-hidden="true" />
		</button>
	);
}

function knowledgeBaseLabelOf(
	dataset: DatasetSummary,
	knowledgeBases: KnowledgeBaseInfo[],
) {
	const link = knowledgeBaseLinkOf(
		dataset,
		knowledgeBases.map((knowledgeBase) => knowledgeBase.id),
	);
	const knowledgeBase = knowledgeBases.find(
		(candidate) => candidate.id === link.knowledgeBaseId,
	);
	if (knowledgeBase) return displayNameOf(knowledgeBase);
	return link.knowledgeBaseId
		? `${link.knowledgeBaseId}, not on this server`
		: NO_KNOWLEDGE_BASE_LABEL;
}

function runnableKnowledgeBaseOf(
	dataset: DatasetSummary,
	knowledgeBases: KnowledgeBaseInfo[],
) {
	const { knowledgeBaseId } = knowledgeBaseLinkOf(
		dataset,
		knowledgeBases.map((knowledgeBase) => knowledgeBase.id),
	);
	return knowledgeBases.find(
		(candidate) => candidate.id === knowledgeBaseId && candidate.ingested,
	);
}

interface DatasetTableProps {
	datasets: DatasetSummary[];
	knowledgeBases: KnowledgeBaseInfo[];
	showsSource: boolean;
	onChooseKnowledgeBase: (datasetId: string) => void;
}

function DatasetTable({
	datasets,
	knowledgeBases,
	showsSource,
	onChooseKnowledgeBase,
}: DatasetTableProps) {
	const deleteDatasets = useDeleteDatasets();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const remove = async (datasetIds: string[]) => {
		setFailureMessage(null);
		try {
			const result = await deleteDatasets.mutateAsync(datasetIds);
			setFailureMessage(
				batchFailureMessage(
					result,
					(datasetId) =>
						datasets.find((dataset) => dataset.dataset_id === datasetId)
							?.name ?? datasetId,
				),
			);
		} catch (error) {
			setFailureMessage(messageOf(error, "The datasets could not be deleted."));
		}
	};
	const columns: DataTableColumn<DatasetSummary>[] = [
		{
			id: "name",
			header: "Dataset",
			icon: Database,
			sortValue: (dataset) => dataset.name,
			cell: (dataset) => (
				<>
					<span className="data-table-name">
						<DataTableRowLink
							to="/datasets/$datasetId"
							params={{ datasetId: dataset.dataset_id }}
						>
							{dataset.name}
						</DataTableRowLink>
						{showsSource && <DatasetSourceTag source={dataset.source} />}
					</span>
					{dataset.description && (
						<p className="data-table-meta" title={dataset.description}>
							{dataset.description}
						</p>
					)}
				</>
			),
		},
		{
			id: "cases",
			header: "Cases",
			icon: Hash,
			align: "end",
			sortValue: (dataset) => dataset.case_count,
			cell: (dataset) => (
				<span className="data-table-number">
					{formatInt(dataset.case_count)}
				</span>
			),
		},
		{
			id: "knowledge-base",
			header: "Knowledge base",
			icon: Layers,
			sortValue: (dataset) => knowledgeBaseLabelOf(dataset, knowledgeBases),
			cell: (dataset) => (
				<KnowledgeBasePicker
					dataset={dataset}
					knowledgeBases={knowledgeBases}
					onChooseKnowledgeBase={onChooseKnowledgeBase}
				/>
			),
		},
		{
			id: "updated",
			header: "Updated",
			icon: Clock,
			align: "end",
			sortValue: (dataset) => dataset.updated_at,
			cell: (dataset) => (
				<span className="data-table-muted">
					{formatDateTime(dataset.updated_at)}
				</span>
			),
		},
	];
	return (
		<>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<DataTable
				label="Datasets"
				columns={columns}
				rows={datasets}
				rowKey={(dataset) => dataset.dataset_id}
				rowLabel={(dataset) => dataset.name}
				status="success"
				empty={null}
				initialSort={{ columnId: "updated", direction: "descending" }}
				toolbar={
					<span>
						Select rows to delete several datasets. Shift-click selects a range.
					</span>
				}
				summary={`${formatInt(datasets.length)} ${datasets.length === 1 ? "dataset" : "datasets"}`}
				rowActions={(dataset) => {
					const knowledgeBase = runnableKnowledgeBaseOf(
						dataset,
						knowledgeBases,
					);
					return (
						<span className="data-table-row-actions">
							{knowledgeBase && (
								<Button asChild variant="text">
									<Link
										to="/experiments/new"
										search={{
											knowledgeBaseId: knowledgeBase.id,
											datasetId: dataset.dataset_id,
										}}
									>
										<Play size={14} aria-hidden="true" />
										Run experiment
									</Link>
								</Button>
							)}
							<ConfirmButton
								icon={Trash2}
								variant="text"
								tone="danger"
								label={`Delete ${dataset.name}`}
								confirmLabel={DATASET_DELETE_CONFIRMATION}
								onConfirm={() => remove([dataset.dataset_id])}
							/>
						</span>
					);
				}}
				selection={{
					actions: (selected, clear) => (
						<ConfirmButton
							variant="quiet"
							tone="danger"
							labelIcon={Trash2}
							label={`Delete ${formatInt(selected.length)}`}
							confirmLabel={`Delete ${formatInt(selected.length)} for good`}
							onConfirm={async () => {
								await remove(selected.map((dataset) => dataset.dataset_id));
								clear();
							}}
						/>
					),
				}}
			/>
		</>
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
				Experiments need a dataset for these knowledge bases.
			</p>
			<DataTable
				label="Knowledge bases without a dataset"
				columns={[
					{
						id: "name",
						header: "Knowledge base",
						icon: Layers,
						sortValue: (knowledgeBase) => displayNameOf(knowledgeBase),
						cell: (knowledgeBase) => (
							<span className="data-table-name">
								{displayNameOf(knowledgeBase)}
							</span>
						),
					},
					{
						id: "documents",
						header: "Documents",
						icon: FileText,
						align: "end",
						sortValue: (knowledgeBase) => knowledgeBase.documents,
						cell: (knowledgeBase) => (
							<span className="data-table-number">
								{formatInt(knowledgeBase.documents)}
							</span>
						),
					},
				]}
				rows={knowledgeBases}
				rowKey={(knowledgeBase) => knowledgeBase.id}
				rowLabel={displayNameOf}
				status="success"
				empty={null}
				rowActions={(knowledgeBase) => (
					<Button asChild variant="text">
						<Link
							to="/datasets/generate"
							search={{ knowledgeBaseId: knowledgeBase.id }}
						>
							<Sparkles size={14} aria-hidden="true" />
							Generate dataset
						</Link>
					</Button>
				)}
			/>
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
							<DatasetTable
								datasets={shown}
								knowledgeBases={knowledgeBases}
								showsSource={source === "all"}
								onChooseKnowledgeBase={onChooseKnowledgeBase}
							/>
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
