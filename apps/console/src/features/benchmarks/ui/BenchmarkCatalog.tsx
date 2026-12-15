import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { messageOf } from "@/shared/api/api-error";
import { Button } from "@/shared/ui/button";
import {
	DataTable,
	type DataTableColumn,
	DataTableRowLink,
} from "@/shared/ui/DataTable";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
	ArrowRightIcon,
	DatabaseIcon,
	DocumentIcon,
	DownloadIcon,
	FlagIcon,
	HashIcon,
	type IconComponent,
	MessageSquareIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { Section } from "@/shared/ui/Section";
import { benchmarksQueryOptions } from "../api/benchmark-queries";
import {
	type BenchmarkSize,
	describeBenchmarkSize,
} from "../model/benchmark-size";
import type { Benchmark } from "../model/benchmark-types";
import { isInstalling } from "../model/install-steps";

const sizeColumn = (
	id: string,
	header: string,
	icon: IconComponent,
	sortField:
		| "document_count"
		| "case_count"
		| "download_bytes"
		| "approximate_tokens",
	shownSize: keyof BenchmarkSize,
): DataTableColumn<Benchmark> => ({
	id,
	header,
	icon,
	align: "end",
	sortValue: (benchmark) => benchmark[sortField],
	cell: (benchmark) => (
		<span className="data-table-number">
			{describeBenchmarkSize(benchmark)[shownSize]}
		</span>
	),
});

const BENCHMARK_COLUMNS: DataTableColumn<Benchmark>[] = [
	{
		id: "name",
		header: "Benchmark",
		icon: FlagIcon,
		fill: true,
		sortValue: (benchmark) => benchmark.title,
		cell: (benchmark) => (
			<>
				<span className="data-table-name">
					<DataTableRowLink
						to="/knowledge-bases/benchmarks/$benchmarkId"
						params={{ benchmarkId: benchmark.benchmark_id }}
					>
						{benchmark.title}
					</DataTableRowLink>
				</span>
				<span className="data-table-meta">{benchmark.license}</span>
			</>
		),
	},
	sizeColumn(
		"documents",
		"Documents",
		DocumentIcon,
		"document_count",
		"documents",
	),
	sizeColumn(
		"questions",
		"Questions",
		MessageSquareIcon,
		"case_count",
		"questions",
	),
	sizeColumn(
		"download",
		"Download",
		DownloadIcon,
		"download_bytes",
		"download",
	),
	sizeColumn(
		"tokens",
		"Tokens to embed",
		HashIcon,
		"approximate_tokens",
		"tokensToEmbed",
	),
];

function BenchmarkAction({ benchmark }: { benchmark: Benchmark }) {
	if (isInstalling(benchmark))
		return <Loader motion="trace" size="inline" label="Installing" />;
	if (benchmark.installed)
		return (
			<Button asChild variant="text">
				<Link
					to="/knowledge-bases/$knowledgeBaseId"
					params={{ knowledgeBaseId: benchmark.knowledge_base_id }}
				>
					Open
					<ArrowRightIcon size={14} aria-hidden="true" />
				</Link>
			</Button>
		);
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

/** The official public benchmarks: a knowledge base and a test set each, installed on request. */
export function BenchmarkCatalog() {
	const benchmarks = useQuery(benchmarksQueryOptions());
	const tableStatus = benchmarks.isPending
		? "pending"
		: benchmarks.isError
			? "error"
			: "success";
	return (
		<Section
			icon={FlagIcon}
			title="Official benchmarks"
			titleId="official-benchmarks-title"
		>
			<DataTable
				label="Official benchmarks"
				columns={BENCHMARK_COLUMNS}
				rows={benchmarks.data}
				rowKey={(benchmark) => benchmark.benchmark_id}
				rowLabel={(benchmark) => benchmark.title}
				status={tableStatus}
				errorMessage={
					benchmarks.isError
						? messageOf(benchmarks.error, "Could not load the benchmarks.")
						: undefined
				}
				onRetry={() => void benchmarks.refetch()}
				initialSort={{ columnId: "name", direction: "ascending" }}
				toolbar={
					<span className="data-table-muted">
						Public test sets with their documents. Results compare with
						published papers.
					</span>
				}
				empty={
					<EmptyState icon={DatabaseIcon} title="No benchmark offered">
						This server offers no official benchmark.
					</EmptyState>
				}
				rowActions={(benchmark) => (
					<span className="data-table-row-actions">
						<BenchmarkAction benchmark={benchmark} />
					</span>
				)}
			/>
		</Section>
	);
}
