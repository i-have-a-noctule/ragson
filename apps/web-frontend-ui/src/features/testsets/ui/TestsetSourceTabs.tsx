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
import { useDeleteTestsets } from "../api/testset-mutations";
import { NO_KNOWLEDGE_BASE_LABEL } from "../model/testset-knowledge-bases";
import {
	countOfSource,
	TESTSET_TAB_TITLES,
	TESTSET_TABS,
	type TestsetTab,
	testsetsOfTab,
	isTestsetTab,
	knowledgeBaseLinkOf,
	knowledgeBasesWithoutTestset,
} from "../model/testset-tabs";
import type { TestsetSummary } from "../model/testset-types";
import { TestsetSourceTag } from "./TestsetSourceTag";

const TAB_ICONS: Record<TestsetTab, LucideIcon> = {
	all: Database,
	generated: Sparkles,
	user: PenLine,
	seed: Box,
};

const TESTSET_DELETE_CONFIRMATION = "Delete for good";

function KnowledgeBasePicker({
	testset,
	knowledgeBases,
	onChooseKnowledgeBase,
}: {
	testset: TestsetSummary;
	knowledgeBases: KnowledgeBaseInfo[];
	onChooseKnowledgeBase: (testsetId: string) => void;
}) {
	const link = knowledgeBaseLinkOf(
		testset,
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
			onClick={() => onChooseKnowledgeBase(testset.testset_id)}
		>
			<span className="sr-only">
				Change the knowledge base of {testset.name}. Now:{" "}
			</span>
			<Layers className="role-picker-icon" aria-hidden="true" />
			<span className="role-picker-model">
				{knowledgeBaseLabelOf(testset, knowledgeBases)}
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
	testset: TestsetSummary,
	knowledgeBases: KnowledgeBaseInfo[],
) {
	const link = knowledgeBaseLinkOf(
		testset,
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
	testset: TestsetSummary,
	knowledgeBases: KnowledgeBaseInfo[],
) {
	const { knowledgeBaseId } = knowledgeBaseLinkOf(
		testset,
		knowledgeBases.map((knowledgeBase) => knowledgeBase.id),
	);
	return knowledgeBases.find(
		(candidate) => candidate.id === knowledgeBaseId && candidate.ingested,
	);
}

interface TestsetTableProps {
	testsets: TestsetSummary[];
	knowledgeBases: KnowledgeBaseInfo[];
	showsSource: boolean;
	onChooseKnowledgeBase: (testsetId: string) => void;
}

function TestsetTable({
	testsets,
	knowledgeBases,
	showsSource,
	onChooseKnowledgeBase,
}: TestsetTableProps) {
	const deleteTestsets = useDeleteTestsets();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const remove = async (testsetIds: string[]) => {
		setFailureMessage(null);
		try {
			const result = await deleteTestsets.mutateAsync(testsetIds);
			setFailureMessage(
				batchFailureMessage(
					result,
					(testsetId) =>
						testsets.find((testset) => testset.testset_id === testsetId)
							?.name ?? testsetId,
				),
			);
		} catch (error) {
			setFailureMessage(messageOf(error, "The testsets could not be deleted."));
		}
	};
	const columns: DataTableColumn<TestsetSummary>[] = [
		{
			id: "name",
			header: "Testset",
			icon: Database,
			sortValue: (testset) => testset.name,
			cell: (testset) => (
				<>
					<span className="data-table-name">
						<DataTableRowLink
							to="/testsets/$testsetId"
							params={{ testsetId: testset.testset_id }}
						>
							{testset.name}
						</DataTableRowLink>
						{showsSource && <TestsetSourceTag source={testset.source} />}
					</span>
					{testset.description && (
						<p className="data-table-meta" title={testset.description}>
							{testset.description}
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
			sortValue: (testset) => testset.case_count,
			cell: (testset) => (
				<span className="data-table-number">
					{formatInt(testset.case_count)}
				</span>
			),
		},
		{
			id: "knowledge-base",
			header: "Knowledge base",
			icon: Layers,
			sortValue: (testset) => knowledgeBaseLabelOf(testset, knowledgeBases),
			cell: (testset) => (
				<KnowledgeBasePicker
					testset={testset}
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
			sortValue: (testset) => testset.updated_at,
			cell: (testset) => (
				<span className="data-table-muted">
					{formatDateTime(testset.updated_at)}
				</span>
			),
		},
	];
	return (
		<>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<DataTable
				label="Testsets"
				columns={columns}
				rows={testsets}
				rowKey={(testset) => testset.testset_id}
				rowLabel={(testset) => testset.name}
				status="success"
				empty={null}
				initialSort={{ columnId: "updated", direction: "descending" }}
				toolbar={
					<span>
						Select rows to delete several testsets. Shift-click selects a range.
					</span>
				}
				summary={`${formatInt(testsets.length)} ${testsets.length === 1 ? "testset" : "testsets"}`}
				rowActions={(testset) => {
					const knowledgeBase = runnableKnowledgeBaseOf(
						testset,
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
											testsetId: testset.testset_id,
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
								label={`Delete ${testset.name}`}
								confirmLabel={TESTSET_DELETE_CONFIRMATION}
								onConfirm={() => remove([testset.testset_id])}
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
								await remove(selected.map((testset) => testset.testset_id));
								clear();
							}}
						/>
					),
				}}
			/>
		</>
	);
}

function KnowledgeBasesWithoutTestset({
	knowledgeBases,
}: {
	knowledgeBases: KnowledgeBaseInfo[];
}) {
	if (knowledgeBases.length === 0) return null;
	return (
		<Section
			icon={Layers}
			title="Knowledge bases without a testset"
			titleId="knowledge-bases-without-testset-title"
		>
			<p className="panel-intro">
				Experiments need a testset for these knowledge bases.
			</p>
			<DataTable
				label="Knowledge bases without a testset"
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
							to="/testsets/generate"
							search={{ knowledgeBaseId: knowledgeBase.id }}
						>
							<Sparkles size={14} aria-hidden="true" />
							Generate testset
						</Link>
					</Button>
				)}
			/>
		</Section>
	);
}

interface TestsetSourceTabsProps {
	testsets: TestsetSummary[];
	knowledgeBases: KnowledgeBaseInfo[];
	tab: TestsetTab;
	onTabChange: (tab: TestsetTab) => void;
	onChooseKnowledgeBase: (testsetId: string) => void;
}

/** The Testsets screen body: one underline tab per source, a knowledge base picker on each row. */
export function TestsetSourceTabs({
	testsets,
	knowledgeBases,
	tab,
	onTabChange,
	onChooseKnowledgeBase,
}: TestsetSourceTabsProps) {
	const withoutTestset = knowledgeBasesWithoutTestset(
		knowledgeBases.map((knowledgeBase) => knowledgeBase.id),
		testsets,
	);
	return (
		<TabsPrimitive.Root
			value={tab}
			onValueChange={(value) => {
				if (isTestsetTab(value)) onTabChange(value);
			}}
			className="models-tabs"
		>
			<TabsPrimitive.List
				className="view-tabs view-tabs-line"
				aria-label="Testsets by source"
			>
				{TESTSET_TABS.map((source) => {
					const Icon = TAB_ICONS[source];
					return (
						<TabsPrimitive.Trigger
							key={source}
							value={source}
							className="view-tab"
						>
							<Icon size={14} aria-hidden="true" />
							{TESTSET_TAB_TITLES[source]}
							<span className="view-tab-count">
								{source === "all"
									? testsets.length
									: countOfSource(testsets, source)}
							</span>
						</TabsPrimitive.Trigger>
					);
				})}
			</TabsPrimitive.List>
			{TESTSET_TABS.map((source) => {
				const shown = testsetsOfTab(testsets, source);
				return (
					<TabsPrimitive.Content
						key={source}
						value={source}
						className="models-tab role-tab-body"
					>
						{shown.length === 0 ? (
							<EmptyState
								icon={TAB_ICONS[source]}
								title={`No testset in ${TESTSET_TAB_TITLES[source]}`}
							>
								Make a testset with New testset: generate it with an agent,
								import a CSV, or write the cases by hand.
							</EmptyState>
						) : (
							<TestsetTable
								testsets={shown}
								knowledgeBases={knowledgeBases}
								showsSource={source === "all"}
								onChooseKnowledgeBase={onChooseKnowledgeBase}
							/>
						)}
						{source === "all" && (
							<KnowledgeBasesWithoutTestset
								knowledgeBases={knowledgeBases.filter((knowledgeBase) =>
									withoutTestset.includes(knowledgeBase.id),
								)}
							/>
						)}
					</TabsPrimitive.Content>
				);
			})}
		</TabsPrimitive.Root>
	);
}
