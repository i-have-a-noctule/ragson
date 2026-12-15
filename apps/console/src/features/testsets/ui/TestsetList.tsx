import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import {
	type Benchmark,
	BenchmarkDocumentationLink,
	benchmarkOfRecord,
	isInstalling,
} from "@/features/benchmarks";
import {
	displayNameOf,
	type KnowledgeBaseInfo,
} from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import type { SortValue } from "@/shared/lib/data-table";
import { formatDate, formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { BenchmarkTag } from "@/shared/ui/BenchmarkTag";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	DataTable,
	type DataTableColumn,
	DataTableRowLink,
} from "@/shared/ui/DataTable";
import { DemoTag } from "@/shared/ui/DemoTag";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
	ActivityIcon,
	ArrowRightIcon,
	ClockIcon,
	DatabaseIcon,
	DownloadIcon,
	FilterIcon,
	HashIcon,
	LayersIcon,
	PlayIcon,
	TrashIcon,
	XIcon,
} from "@/shared/ui/icons";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { useDeleteTestsets } from "../api/testset-mutations";
import {
	countOfSource,
	countOfStatus,
	filteredTestsets,
	isTestsetSource,
	knowledgeBaseFilterOptions,
	knowledgeBaseLinkOf,
	TESTSET_SOURCE_TITLES,
	TESTSET_SOURCES,
	type TestsetsSearch,
} from "../model/testset-filters";
import { NO_KNOWLEDGE_BASE_LABEL } from "../model/testset-knowledge-bases";
import {
	isTestsetStatus,
	TESTSET_STATUS_TITLES,
	TESTSET_STATUSES,
	testsetAttentionOf,
	testsetStatusOf,
} from "../model/testset-readiness";
import { type TestsetRow, testsetRows } from "../model/testset-rows";
import type { TestsetSummary } from "../model/testset-types";
import { TestsetAttentionMark } from "./TestsetAttentionMark";
import { TestsetSourceTag } from "./TestsetSourceTag";

const TESTSET_DELETE_CONFIRMATION = "Delete for good";
const ALL_KNOWLEDGE_BASES = "all-knowledge-bases";
const ALL_SOURCES = "all-sources";
const ALL_STATUSES = "all-statuses";

const countLabel = (count: number) =>
	`${formatInt(count)} ${count === 1 ? "test set" : "test sets"}`;

function knowledgeBaseOf(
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
	const label = knowledgeBase
		? displayNameOf(knowledgeBase)
		: link.knowledgeBaseId
			? `${link.knowledgeBaseId}, not on this server`
			: NO_KNOWLEDGE_BASE_LABEL;
	return { knowledgeBase, label };
}

function OfferNameCell({ benchmark }: { benchmark: Benchmark }) {
	return (
		<>
			<span className="data-table-name" title={benchmark.title}>
				<DataTableRowLink
					to="/knowledge-bases/benchmarks/$benchmarkId"
					params={{ benchmarkId: benchmark.benchmark_id }}
				>
					{benchmark.title}
				</DataTableRowLink>
				<BenchmarkTag />
				<BenchmarkDocumentationLink benchmark={benchmark} />
			</span>
			<p className="data-table-meta testset-row-meta">
				<TestsetSourceTag source="benchmark" />
				<span>Installs with its knowledge base</span>
			</p>
		</>
	);
}

function OfferStatePill({ benchmark }: { benchmark: Benchmark }) {
	if (isInstalling(benchmark))
		return <StatusPill status="running" label="Installing" />;
	if (benchmark.install?.status === "failed")
		return <StatusPill status="failed" label="Install failed" />;
	return <StatusPill status="pending" label="Not installed" />;
}

interface OfferCell {
	sortValue: (benchmark: Benchmark) => SortValue;
	cell: (benchmark: Benchmark) => ReactNode;
}

const NO_OFFER_CELL: OfferCell = { sortValue: () => null, cell: () => null };

function withOfferCell(
	column: DataTableColumn<TestsetSummary>,
	offer: OfferCell = NO_OFFER_CELL,
): DataTableColumn<TestsetRow> {
	return {
		...column,
		sortValue: (row) =>
			row.kind === "testset"
				? (column.sortValue?.(row.testset) ?? null)
				: offer.sortValue(row.benchmark),
		cell: (row) =>
			row.kind === "testset"
				? column.cell(row.testset)
				: offer.cell(row.benchmark),
	};
}

function columnsFor(
	knowledgeBases: KnowledgeBaseInfo[],
	benchmarks: readonly Benchmark[],
): DataTableColumn<TestsetRow>[] {
	const testsetColumns = testsetColumnsFor(knowledgeBases, benchmarks);
	const offerCells: Record<string, OfferCell> = {
		name: {
			sortValue: (benchmark) => benchmark.title,
			cell: (benchmark) => <OfferNameCell benchmark={benchmark} />,
		},
		status: {
			sortValue: () => TESTSET_STATUSES.length,
			cell: (benchmark) => <OfferStatePill benchmark={benchmark} />,
		},
		"knowledge-base": {
			sortValue: (benchmark) => benchmark.title,
			cell: (benchmark) => (
				<span className="data-table-muted">{benchmark.title}</span>
			),
		},
		cases: {
			sortValue: (benchmark) => benchmark.case_count,
			cell: (benchmark) => (
				<span className="data-table-number">
					{formatInt(benchmark.case_count)}
				</span>
			),
		},
	};
	return testsetColumns.map((column) =>
		withOfferCell(column, offerCells[column.id]),
	);
}

function testsetColumnsFor(
	knowledgeBases: KnowledgeBaseInfo[],
	benchmarks: readonly Benchmark[],
): DataTableColumn<TestsetSummary>[] {
	return [
		{
			id: "name",
			header: "Test set",
			icon: DatabaseIcon,
			fill: true,
			sortValue: (testset) => testset.name,
			cell: (testset) => {
				const attention = testsetAttentionOf(testset, knowledgeBases);
				const benchmark =
					testset.source === "benchmark"
						? benchmarkOfRecord(benchmarks, testset.testset_id)
						: undefined;
				return (
					<>
						<span className="data-table-name" title={testset.name}>
							<DataTableRowLink
								to="/testsets/$testsetId"
								params={{ testsetId: testset.testset_id }}
							>
								{testset.name}
							</DataTableRowLink>
							{testset.source === "benchmark" && <BenchmarkTag />}
							{benchmark && (
								<BenchmarkDocumentationLink benchmark={benchmark} />
							)}
							<DemoTag recordId={testset.testset_id} />
							{attention && <TestsetAttentionMark attention={attention} />}
						</span>
						<p className="data-table-meta testset-row-meta">
							<TestsetSourceTag source={testset.source} />
							{testset.description && (
								<span title={testset.description}>{testset.description}</span>
							)}
						</p>
					</>
				);
			},
		},
		{
			id: "status",
			header: "Status",
			icon: ActivityIcon,
			sortValue: (testset) =>
				TESTSET_STATUSES.indexOf(testsetStatusOf(testset, knowledgeBases)),
			cell: (testset) =>
				testsetStatusOf(testset, knowledgeBases) === "ready" ? (
					<StatusPill
						status="done"
						label={TESTSET_STATUS_TITLES.ready}
						showsMarker={false}
					/>
				) : (
					<StatusPill status="failed" label={TESTSET_STATUS_TITLES.attention} />
				),
		},
		{
			id: "knowledge-base",
			header: "Knowledge base",
			icon: LayersIcon,
			sortValue: (testset) => knowledgeBaseOf(testset, knowledgeBases).label,
			cell: (testset) => {
				const { knowledgeBase, label } = knowledgeBaseOf(
					testset,
					knowledgeBases,
				);
				return (
					<span className="testset-knowledge-base">
						<span className={knowledgeBase ? undefined : "data-table-muted"}>
							{label}
						</span>
					</span>
				);
			},
		},
		{
			id: "cases",
			header: "Cases",
			icon: HashIcon,
			align: "end",
			sortValue: (testset) => testset.case_count,
			cell: (testset) => (
				<span className="data-table-number">
					{formatInt(testset.case_count)}
				</span>
			),
		},
		{
			id: "updated",
			header: "Updated",
			icon: ClockIcon,
			align: "end",
			sortValue: (testset) => testset.updated_at,
			cell: (testset) => (
				<span
					className="data-table-muted"
					title={formatDateTime(testset.updated_at)}
				>
					{formatDate(testset.updated_at)}
				</span>
			),
		},
	];
}

interface TestsetListProps {
	tableStatus: "pending" | "success";
	testsets: TestsetSummary[];
	benchmarks: Benchmark[];
	offers: Benchmark[];
	knowledgeBases: KnowledgeBaseInfo[];
	search: TestsetsSearch;
	onSearchChange: (search: TestsetsSearch) => void;
}

/** Every test set in one data table, and the test set of every official benchmark this server can install, filtered by status, knowledge base and source. */
export function TestsetList({
	tableStatus,
	testsets,
	benchmarks,
	offers,
	knowledgeBases,
	search,
	onSearchChange,
}: TestsetListProps) {
	const deleteTestsets = useDeleteTestsets();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const knowledgeBaseName = (knowledgeBaseId: string) => {
		const knowledgeBase = knowledgeBases.find(
			(candidate) => candidate.id === knowledgeBaseId,
		);
		return knowledgeBase && displayNameOf(knowledgeBase);
	};
	const knowledgeBaseOptions = knowledgeBaseFilterOptions(
		testsets,
		knowledgeBaseName,
	);
	const knowledgeBaseId = knowledgeBaseOptions.some(
		(option) => option.knowledgeBaseId === search.knowledgeBase,
	)
		? search.knowledgeBase
		: undefined;
	const { source, status } = search;
	const isFiltered =
		knowledgeBaseId !== undefined ||
		source !== undefined ||
		status !== undefined;
	const filters = { source, knowledgeBaseId, status };
	const shownTestsets = filteredTestsets(testsets, filters, knowledgeBases);
	const shown = testsetRows(shownTestsets, offers, filters);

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
			setFailureMessage(
				messageOf(error, "The test sets could not be deleted."),
			);
		}
	};

	return (
		<>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<DataTable
				label="Test sets"
				columns={columnsFor(knowledgeBases, benchmarks)}
				rows={shown}
				rowKey={(row) => row.id}
				rowLabel={(row) =>
					row.kind === "testset" ? row.testset.name : row.benchmark.title
				}
				status={tableStatus}
				initialSort={{ columnId: "updated", direction: "descending" }}
				toolbar={
					<span className="table-filters">
						<Select
							value={status ?? ALL_STATUSES}
							onValueChange={(value) =>
								onSearchChange({
									source,
									knowledgeBase: knowledgeBaseId,
									status: isTestsetStatus(value) ? value : undefined,
								})
							}
						>
							<SelectTrigger
								className="table-filter-trigger"
								aria-label="Status"
							>
								<ActivityIcon size={14} aria-hidden="true" />
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={ALL_STATUSES}>All statuses</SelectItem>
								{TESTSET_STATUSES.map((option) => (
									<SelectItem key={option} value={option}>
										{TESTSET_STATUS_TITLES[option]} (
										{formatInt(countOfStatus(testsets, option, knowledgeBases))}
										)
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<Select
							value={knowledgeBaseId ?? ALL_KNOWLEDGE_BASES}
							onValueChange={(value) =>
								onSearchChange({
									status,
									source,
									knowledgeBase:
										value === ALL_KNOWLEDGE_BASES ? undefined : value,
								})
							}
						>
							<SelectTrigger
								className="table-filter-trigger"
								aria-label="Knowledge base"
							>
								<LayersIcon size={14} aria-hidden="true" />
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={ALL_KNOWLEDGE_BASES}>
									All knowledge bases
								</SelectItem>
								{knowledgeBaseOptions.map((option) => (
									<SelectItem
										key={option.knowledgeBaseId}
										value={option.knowledgeBaseId}
									>
										{option.label} ({formatInt(option.testsetCount)})
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<Select
							value={source ?? ALL_SOURCES}
							onValueChange={(value) =>
								onSearchChange({
									status,
									knowledgeBase: knowledgeBaseId,
									source: isTestsetSource(value) ? value : undefined,
								})
							}
						>
							<SelectTrigger
								className="table-filter-trigger"
								aria-label="Source"
							>
								<FilterIcon size={14} aria-hidden="true" />
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={ALL_SOURCES}>All sources</SelectItem>
								{TESTSET_SOURCES.map((option) => (
									<SelectItem key={option} value={option}>
										{TESTSET_SOURCE_TITLES[option]} (
										{formatInt(
											countOfSource(testsets, option) +
												(option === "benchmark" ? offers.length : 0),
										)}
										)
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						{isFiltered && (
							<Button
								type="button"
								variant="quiet"
								onClick={() => onSearchChange({})}
							>
								<XIcon size={14} aria-hidden="true" />
								Clear filters
							</Button>
						)}
					</span>
				}
				summary={
					isFiltered
						? `${formatInt(shown.length)} of ${countLabel(testsets.length + offers.length)}`
						: `${countLabel(testsets.length)}${offers.length > 0 ? ` · ${formatInt(offers.length)} to install` : ""}`
				}
				empty={
					isFiltered ? (
						<EmptyState
							icon={FilterIcon}
							title="No test set matches these filters"
							action={
								<Button
									type="button"
									variant="secondary"
									onClick={() => onSearchChange({})}
								>
									<XIcon size={14} aria-hidden="true" />
									Clear filters
								</Button>
							}
						>
							Choose another status, knowledge base or source, or clear the
							filters to see every test set.
						</EmptyState>
					) : (
						<EmptyState icon={DatabaseIcon} title="No test set yet">
							Make a test set with New test set: generate it with an agent,
							import a CSV, or write the cases by hand.
						</EmptyState>
					)
				}
				rowActions={(row) => {
					if (row.kind === "benchmark_offer")
						return (
							<span className="data-table-row-actions">
								{!isInstalling(row.benchmark) && (
									<Button asChild variant="text">
										<Link
											to="/knowledge-bases/benchmarks/$benchmarkId"
											params={{ benchmarkId: row.benchmark.benchmark_id }}
										>
											<DownloadIcon size={14} aria-hidden="true" />
											Install
											<ArrowRightIcon size={14} aria-hidden="true" />
										</Link>
									</Button>
								)}
							</span>
						);
					const { testset } = row;
					const { knowledgeBase } = knowledgeBaseOf(testset, knowledgeBases);
					const canRun = testsetAttentionOf(testset, knowledgeBases) === null;
					return (
						<span className="data-table-row-actions">
							{knowledgeBase && canRun && (
								<Button asChild variant="text">
									<Link
										to="/experiments/new"
										search={{
											knowledgeBaseId: knowledgeBase.id,
											testsetId: testset.testset_id,
										}}
									>
										<PlayIcon size={14} aria-hidden="true" />
										Run experiment
									</Link>
								</Button>
							)}
							<ConfirmButton
								icon={TrashIcon}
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
					isSelectable: (row) => row.kind === "testset",
					unselectableReason:
						"A benchmark that is not installed has no test set to delete.",
					actions: (selected, clear) => (
						<ConfirmButton
							variant="quiet"
							tone="danger"
							labelIcon={TrashIcon}
							label={`Delete ${formatInt(selected.length)}`}
							confirmLabel={`Delete ${formatInt(selected.length)} for good`}
							onConfirm={async () => {
								await remove(selected.map((row) => row.id));
								clear();
							}}
						/>
					),
				}}
			/>
		</>
	);
}
