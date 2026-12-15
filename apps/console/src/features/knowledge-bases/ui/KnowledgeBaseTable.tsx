import { Link } from "@tanstack/react-router";
import {
	type Benchmark,
	BenchmarkDocumentationLink,
	benchmarkOfRecord,
	describeBenchmarkSize,
	isInstalling,
} from "@/features/benchmarks";
import { formatInt } from "@/shared/lib/format";
import { BenchmarkTag } from "@/shared/ui/BenchmarkTag";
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
import { DemoTag } from "@/shared/ui/DemoTag";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
	ActivityIcon,
	AlertIcon,
	ArrowRightIcon,
	ChevronRightIcon,
	DocumentIcon,
	DownloadIcon,
	FilterIcon,
	FlagIcon,
	HashIcon,
	type IconComponent,
	LayersIcon,
	LayoutGridIcon,
	PlusIcon,
	TrashIcon,
	UploadIcon,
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
import { isCurrentDefault, lacksDefaultIndex } from "../model/index-catalog";
import { indexLabelText } from "../model/index-label";
import { displayNameOf } from "../model/knowledge-base-details";
import {
	countOfOriginRows,
	type KnowledgeBaseFilters,
	type KnowledgeBaseRow,
	knowledgeBaseRows,
} from "../model/knowledge-base-rows";
import {
	countOfStage,
	isBenchmark,
	isKnowledgeBaseOriginFilter,
	isKnowledgeBaseStage,
	KNOWLEDGE_BASE_ORIGIN_FILTERS,
	KNOWLEDGE_BASE_STAGES,
	type KnowledgeBaseOriginFilter,
	type KnowledgeBaseStage,
	ORIGIN_FILTER_TITLES,
	STAGE_TITLES,
	type StagedKnowledgeBase,
	stageOf,
} from "../model/knowledge-base-stages";
import { attentionReasons, NO_INDEX_NOTES } from "../model/pipeline-stages";
import { IndexBuildProgress } from "./IndexBuildProgress";
import { IndexName } from "./IndexName";
import { KeyRejectedFix } from "./KeyRejectedFix";
import { KnowledgeBaseStatePill } from "./KnowledgeBaseStatePill";

const ALL_STATUSES = "all-statuses";
const ALL_ORIGINS = "all-origins";

const FILTERED_EMPTY_TITLES: Record<KnowledgeBaseStage, string> = {
	ready: "No knowledge base is ready to search",
	in_progress: "No knowledge base is in progress",
	attention: "No knowledge base needs attention",
};

const ORIGIN_EMPTY_TITLES: Record<KnowledgeBaseOriginFilter, string> = {
	benchmarks: "No official benchmark is installed",
	yours: "No knowledge base of your own yet",
};

const NO_FILTERS: KnowledgeBaseFilters = {
	status: undefined,
	origin: undefined,
};

function filteredEmptyTitle({ status, origin }: KnowledgeBaseFilters) {
	if (status) return FILTERED_EMPTY_TITLES[status];
	if (origin) return ORIGIN_EMPTY_TITLES[origin];
	return "";
}

const countOf = (value: number, noun: string) =>
	`${formatInt(value)} ${noun}${value === 1 ? "" : "s"}`;

type OpenKnowledgeBase = (knowledgeBaseId: string) => void;

const isDeletable = (row: KnowledgeBaseRow) =>
	row.kind === "knowledge_base" &&
	row.staged.knowledgeBase.origin !== "built_in";

const nameOfRow = (row: KnowledgeBaseRow) =>
	row.kind === "knowledge_base"
		? displayNameOf(row.staged.knowledgeBase)
		: row.benchmark.title;

function OfferNameCell({ benchmark }: { benchmark: Benchmark }) {
	const size = describeBenchmarkSize(benchmark);
	return (
		<>
			<span className="data-table-name">
				<DataTableRowLink
					to="/knowledge-bases/benchmarks/$benchmarkId"
					params={{ benchmarkId: benchmark.benchmark_id }}
				>
					{benchmark.title}
				</DataTableRowLink>
				<BenchmarkTag />
			</span>
			<span className="data-table-meta">
				<BenchmarkDocumentationLink benchmark={benchmark} /> · {size.questions}{" "}
				questions · {size.tokensToEmbed} tokens to embed
			</span>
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

function InstallBenchmark({ benchmark }: { benchmark: Benchmark }) {
	return (
		<Button asChild variant="text">
			<Link
				to="/knowledge-bases/benchmarks/$benchmarkId"
				params={{ benchmarkId: benchmark.benchmark_id }}
			>
				<DownloadIcon size={14} aria-hidden="true" />
				Install
				<ArrowRightIcon size={14} aria-hidden="true" />
			</Link>
		</Button>
	);
}

function ProgressNote({ staged }: { staged: StagedKnowledgeBase }) {
	const { knowledgeBase, indexes } = staged;
	const building = indexes.find((index) => index.status === "building");
	if (building)
		return (
			<span className="data-table-progress">
				<span className="data-table-meta">
					Building index{" "}
					{indexLabelText(
						building.index_id,
						building.chunking,
						building.options,
					)}
				</span>
				<IndexBuildProgress progress={building.progress} />
			</span>
		);
	return (
		<span className="data-table-meta">
			{NO_INDEX_NOTES[knowledgeBase.origin]}
		</span>
	);
}

function ProblemNote({ staged }: { staged: StagedKnowledgeBase }) {
	const reasons = attentionReasons(staged.knowledgeBase, staged.indexes);
	return (
		<span className="data-table-problems">
			{reasons.map((reason) => (
				<span key={reason.key} className="store-problem">
					<span className="row-problem">
						<AlertIcon aria-hidden="true" />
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

function NameCell({
	staged,
	filters,
	benchmark,
}: {
	staged: StagedKnowledgeBase;
	filters: KnowledgeBaseFilters;
	benchmark: Benchmark | undefined;
}) {
	const { knowledgeBase } = staged;
	const stage = stageOf(staged);
	return (
		<>
			<span className="data-table-name">
				<DataTableRowLink
					to="/knowledge-bases/$knowledgeBaseId"
					params={{ knowledgeBaseId: knowledgeBase.id }}
					search={filters}
				>
					{displayNameOf(knowledgeBase)}
				</DataTableRowLink>
				{knowledgeBase.origin === "built_in" && (
					<span className="tag">Built in</span>
				)}
				{isBenchmark(knowledgeBase) && <BenchmarkTag />}
				<DemoTag recordId={knowledgeBase.id} />
			</span>
			{stage === "in_progress" && <ProgressNote staged={staged} />}
			{isBenchmark(knowledgeBase) && benchmark && (
				<span className="data-table-meta">
					<BenchmarkDocumentationLink benchmark={benchmark} />
				</span>
			)}
			{stage === "attention" && <ProblemNote staged={staged} />}
		</>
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
	const defaultIndex = indexes.find(isCurrentDefault);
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
			<LayoutGridIcon className="role-picker-icon" aria-hidden="true" />
			{defaultIndex ? (
				<>
					<IndexName
						indexId={defaultIndex.index_id}
						chunking={defaultIndex.chunking}
						options={defaultIndex.options}
						className="role-picker-model"
					/>
					<span className="mc-sub">{defaultIndex.vector_store_name}</span>
				</>
			) : (
				<span className="role-picker-model">No default index</span>
			)}
			<ChevronRightIcon className="role-picker-chevron" aria-hidden="true" />
		</button>
	);
}

const OFFER_STATUS_ORDER = KNOWLEDGE_BASE_STAGES.length;

const numberColumn = (
	id: string,
	header: string,
	icon: IconComponent,
	countOf: (staged: StagedKnowledgeBase) => number,
	offerCountOf: (benchmark: Benchmark) => number | null = () => null,
): DataTableColumn<KnowledgeBaseRow> => {
	const rowCountOf = (row: KnowledgeBaseRow) =>
		row.kind === "knowledge_base"
			? countOf(row.staged)
			: offerCountOf(row.benchmark);
	return {
		id,
		header,
		icon,
		align: "end",
		sortValue: rowCountOf,
		cell: (row) => {
			const value = rowCountOf(row);
			return (
				value !== null && (
					<span className="data-table-number">{formatInt(value)}</span>
				)
			);
		},
	};
};

function columnsOf(
	filters: KnowledgeBaseFilters,
	benchmarks: readonly Benchmark[],
	onOpenDefaultIndex: OpenKnowledgeBase,
): DataTableColumn<KnowledgeBaseRow>[] {
	return [
		{
			id: "name",
			header: "Knowledge base",
			icon: LayersIcon,
			fill: true,
			sortValue: nameOfRow,
			cell: (row) =>
				row.kind === "knowledge_base" ? (
					<NameCell
						staged={row.staged}
						filters={filters}
						benchmark={benchmarkOfRecord(benchmarks, row.id)}
					/>
				) : (
					<OfferNameCell benchmark={row.benchmark} />
				),
		},
		{
			id: "status",
			header: "Status",
			icon: ActivityIcon,
			sortValue: (row) =>
				row.kind === "knowledge_base"
					? KNOWLEDGE_BASE_STAGES.indexOf(stageOf(row.staged))
					: OFFER_STATUS_ORDER,
			cell: (row) =>
				row.kind === "knowledge_base" ? (
					<KnowledgeBaseStatePill state={row.staged.state} />
				) : (
					<OfferStatePill benchmark={row.benchmark} />
				),
		},
		numberColumn(
			"documents",
			"Documents",
			DocumentIcon,
			(staged) => staged.knowledgeBase.documents,
			(benchmark) => benchmark.document_count,
		),
		numberColumn(
			"chunks",
			"Chunks",
			HashIcon,
			(staged) => staged.knowledgeBase.chunks,
		),
		numberColumn(
			"indexes",
			"Indexes",
			LayoutGridIcon,
			(staged) => staged.indexes.length,
		),
		{
			id: "default-index",
			header: "Default index",
			icon: LayoutGridIcon,
			sortValue: (row) =>
				row.kind === "knowledge_base"
					? (row.staged.indexes.find(isCurrentDefault)?.index_id ?? null)
					: null,
			cell: (row) =>
				row.kind === "knowledge_base" &&
				(stageOf(row.staged) === "ready" ||
					lacksDefaultIndex(row.staged.indexes)) && (
					<DefaultIndexPicker
						staged={row.staged}
						onOpenDefaultIndex={onOpenDefaultIndex}
					/>
				),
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
				<PlusIcon size={14} aria-hidden="true" />
				Build index
			</Link>
		</Button>
	);
}

function ContinueSetup({ staged }: { staged: StagedKnowledgeBase }) {
	const { knowledgeBase, indexes } = staged;
	const isBuilding = indexes.some((index) => index.status === "building");
	if (isBuilding || knowledgeBase.origin === "built_in") return null;
	if (isBenchmark(knowledgeBase)) return <BuildIndex staged={staged} />;
	return (
		<Button asChild variant="text">
			<Link
				to="/knowledge-bases/new"
				search={{ knowledgeBaseId: knowledgeBase.id, step: "chunking" }}
			>
				Continue setup
				<ArrowRightIcon size={14} aria-hidden="true" />
			</Link>
		</Button>
	);
}

interface KnowledgeBaseTableProps {
	staged: StagedKnowledgeBase[];
	benchmarks: Benchmark[];
	offers: Benchmark[];
	tableStatus: "pending" | "error" | "success";
	errorMessage?: string;
	onRetry: () => void;
	filters: KnowledgeBaseFilters;
	onFiltersChange: (filters: KnowledgeBaseFilters) => void;
	onOpenDefaultIndex: OpenKnowledgeBase;
	onDelete: (knowledgeBaseIds: string[]) => Promise<void>;
}

/** Every knowledge base in one data table, and every official benchmark this server can install, with filters by status and origin. */
export function KnowledgeBaseTable({
	staged,
	benchmarks,
	offers,
	tableStatus,
	errorMessage,
	onRetry,
	filters,
	onFiltersChange,
	onOpenDefaultIndex,
	onDelete,
}: KnowledgeBaseTableProps) {
	const { status, origin } = filters;
	const shown = knowledgeBaseRows(staged, offers, filters);
	const offerNote =
		offers.length > 0
			? ` · ${countOf(offers.length, "benchmark")} to install`
			: "";
	const isFiltered = status !== undefined || origin !== undefined;
	return (
		<DataTable
			label="Knowledge bases"
			columns={columnsOf(filters, benchmarks, onOpenDefaultIndex)}
			rows={shown}
			rowKey={(row) => row.id}
			rowLabel={nameOfRow}
			status={tableStatus}
			errorMessage={errorMessage}
			onRetry={onRetry}
			initialSort={{ columnId: "name", direction: "ascending" }}
			toolbar={
				<span className="table-filters">
					<Select
						value={status ?? ALL_STATUSES}
						onValueChange={(value) =>
							onFiltersChange({
								origin,
								status: isKnowledgeBaseStage(value) ? value : undefined,
							})
						}
					>
						<SelectTrigger className="table-filter-trigger" aria-label="Status">
							<ActivityIcon size={14} aria-hidden="true" />
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={ALL_STATUSES}>All statuses</SelectItem>
							{KNOWLEDGE_BASE_STAGES.map((option) => (
								<SelectItem key={option} value={option}>
									{STAGE_TITLES[option]} (
									{formatInt(countOfStage(staged, option))})
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<Select
						value={origin ?? ALL_ORIGINS}
						onValueChange={(value) =>
							onFiltersChange({
								status,
								origin: isKnowledgeBaseOriginFilter(value) ? value : undefined,
							})
						}
					>
						<SelectTrigger className="table-filter-trigger" aria-label="Origin">
							<FlagIcon size={14} aria-hidden="true" />
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={ALL_ORIGINS}>All origins</SelectItem>
							{KNOWLEDGE_BASE_ORIGIN_FILTERS.map((option) => (
								<SelectItem key={option} value={option}>
									{ORIGIN_FILTER_TITLES[option]} (
									{formatInt(countOfOriginRows(staged, offers, option))})
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					{isFiltered && (
						<Button
							type="button"
							variant="quiet"
							onClick={() => onFiltersChange(NO_FILTERS)}
						>
							<XIcon size={14} aria-hidden="true" />
							Clear filter
						</Button>
					)}
					<span className="data-table-muted">
						A new experiment contender starts with the default index.
					</span>
				</span>
			}
			summary={
				isFiltered
					? `${formatInt(shown.length)} of ${countOf(staged.length + offers.length, "row")}`
					: `${countOf(staged.length, "knowledge base")}${offerNote}`
			}
			empty={
				isFiltered ? (
					<EmptyState
						icon={FilterIcon}
						title={filteredEmptyTitle(filters)}
						action={
							<Button
								type="button"
								variant="secondary"
								onClick={() => onFiltersChange(NO_FILTERS)}
							>
								<XIcon size={14} aria-hidden="true" />
								Clear filter
							</Button>
						}
					>
						Choose another filter, or clear the filter to see every knowledge
						base.
					</EmptyState>
				) : (
					<EmptyState
						icon={LayersIcon}
						title="No knowledge base yet"
						action={
							<Button asChild variant="secondary">
								<Link to="/knowledge-bases/new">
									<UploadIcon size={14} aria-hidden="true" />
									Upload documents
								</Link>
							</Button>
						}
					>
						A knowledge base holds the documents that experiments search. Upload
						documents or import an OKF bundle to create the first one.
					</EmptyState>
				)
			}
			rowActions={(row) => {
				if (row.kind === "benchmark_offer")
					return (
						<span className="data-table-row-actions">
							{!isInstalling(row.benchmark) && (
								<InstallBenchmark benchmark={row.benchmark} />
							)}
						</span>
					);
				const stage = stageOf(row.staged);
				return (
					<span className="data-table-row-actions">
						{stage === "ready" && <BuildIndex staged={row.staged} />}
						{stage === "in_progress" && <ContinueSetup staged={row.staged} />}
						{isDeletable(row) && (
							<ConfirmButton
								icon={TrashIcon}
								variant="text"
								tone="danger"
								label={`Delete ${nameOfRow(row)}`}
								confirmLabel="Delete for good"
								confirmNote="Removes its documents, every index, the graph and its test set links."
								onConfirm={() => onDelete([row.id])}
							/>
						)}
					</span>
				);
			}}
			selection={{
				isSelectable: isDeletable,
				unselectableReason:
					"Built-in knowledge bases and benchmarks not installed cannot be deleted.",
				actions: (selected, clear) => (
					<ConfirmButton
						variant="quiet"
						tone="danger"
						labelIcon={TrashIcon}
						label={`Delete ${formatInt(selected.length)}`}
						confirmLabel={`Delete ${formatInt(selected.length)} for good`}
						confirmNote="Removes their documents, every index, the graph and their test set links."
						onConfirm={async () => {
							await onDelete(selected.map((row) => row.id));
							clear();
						}}
					/>
				),
			}}
		/>
	);
}
