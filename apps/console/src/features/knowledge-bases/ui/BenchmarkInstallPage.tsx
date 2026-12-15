import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { messageOf } from "@/shared/api/api-error";
import { useRotatingMessage } from "@/shared/hooks/useRotatingMessage";
import { progressPercent } from "@/shared/lib/progress";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
	ArrowRightIcon,
	DocumentIcon,
	DownloadIcon,
	ExternalLinkIcon,
	FlagIcon,
	HashIcon,
	LayersIcon,
	MessageSquareIcon,
	PlusIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { Section } from "@/shared/ui/Section";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import {
	useInstallBenchmark,
	useRefreshAfterInstall,
} from "../api/benchmark-mutations";
import { benchmarksQueryOptions } from "../api/benchmark-queries";
import { describeBenchmarkSize } from "../model/benchmark-size";
import type { Benchmark } from "../model/benchmark-types";
import { installCaption, isInstalling } from "../model/install-steps";

const INSTALL_MESSAGES = [
	"Fetching the published bundle",
	"Checking every file of the archive",
	"Placing the documents",
];

function BenchmarkFacts({ benchmark }: { benchmark: Benchmark }) {
	const size = describeBenchmarkSize(benchmark);
	return (
		<StatTiles label={`Size of ${benchmark.title}`}>
			<StatTile icon={DocumentIcon} label="Documents" value={size.documents} />
			<StatTile
				icon={MessageSquareIcon}
				label="Questions"
				value={size.questions}
			/>
			<StatTile icon={DownloadIcon} label="Download" value={size.download} />
			<StatTile
				icon={HashIcon}
				label="Tokens to embed"
				value={size.tokensToEmbed}
				note="An estimate: the chunking you pick decides it"
			/>
		</StatTiles>
	);
}

function BenchmarkTerms({ benchmark }: { benchmark: Benchmark }) {
	return (
		<Section icon={FlagIcon} title="What you get">
			<p className="hint">
				A knowledge base with no index, and one test set with every question.
				You build the index, so you choose its chunking and its embedding model
				before any paid call.
			</p>
			<dl className="kv">
				<dt>License</dt>
				<dd>{benchmark.license}</dd>
				<dt>Attribution</dt>
				<dd>{benchmark.attribution}</dd>
				<dt>Source</dt>
				<dd>
					<a
						className="source-link"
						href={benchmark.source_url}
						target="_blank"
						rel="noopener noreferrer"
					>
						{benchmark.source_url}
						<ExternalLinkIcon size={12} aria-hidden="true" />
					</a>
				</dd>
			</dl>
		</Section>
	);
}

function InstallProgress({ benchmark }: { benchmark: Benchmark }) {
	const message = useRotatingMessage(INSTALL_MESSAGES);
	const progress = benchmark.install?.progress;
	return (
		<ProgressBar
			motion="fill"
			percent={progressPercent(progress)}
			label="Install progress"
			caption={installCaption(progress)}
			message={message}
		/>
	);
}

function NextStep({ benchmark }: { benchmark: Benchmark }) {
	return (
		<Section icon={LayersIcon} title="Installed">
			<p className="hint">
				{benchmark.title} is a knowledge base and a test set now. Build an index
				to run experiments on it.
			</p>
			<span className="data-table-row-actions">
				<Button asChild variant="text">
					<Link
						to="/knowledge-bases/$knowledgeBaseId"
						params={{ knowledgeBaseId: benchmark.knowledge_base_id }}
					>
						Open the knowledge base
						<ArrowRightIcon size={14} aria-hidden="true" />
					</Link>
				</Button>
				<Button asChild variant="secondary">
					<Link
						to="/knowledge-bases/new-index"
						search={{ knowledgeBaseId: benchmark.knowledge_base_id }}
					>
						<PlusIcon size={14} aria-hidden="true" />
						Build index
					</Link>
				</Button>
			</span>
		</Section>
	);
}

function InstallBody({ benchmark }: { benchmark: Benchmark }) {
	const install = useInstallBenchmark();
	const installing = isInstalling(benchmark);
	const isDone = benchmark.installed && !installing;
	useRefreshAfterInstall(isDone);
	const startInstall = () => install.mutate(benchmark.benchmark_id);
	const isRunning = install.isPending || installing;
	const failure =
		benchmark.install?.status === "failed" ? benchmark.install.error : null;
	const size = describeBenchmarkSize(benchmark);
	return (
		<>
			<PageHeader
				icon={LayersIcon}
				title={`Install ${benchmark.title}`}
				titleId="benchmark-install-title"
				description={benchmark.description}
				actions={
					!benchmark.installed && (
						<Button
							type="button"
							variant="primary"
							disabled={isRunning}
							onClick={startInstall}
						>
							<DownloadIcon size={14} aria-hidden="true" />
							Install · {size.download}
						</Button>
					)
				}
			/>
			<BenchmarkFacts benchmark={benchmark} />
			{install.isError && (
				<Alert>
					{messageOf(install.error, "The install could not start.")}
				</Alert>
			)}
			{failure && (
				<Alert>
					The install stopped: {failure}
					<Button type="button" variant="quiet" onClick={startInstall}>
						Try again
					</Button>
				</Alert>
			)}
			{installing && <InstallProgress benchmark={benchmark} />}
			{isDone && <NextStep benchmark={benchmark} />}
			<BenchmarkTerms benchmark={benchmark} />
		</>
	);
}

/** One official benchmark before and during its install: its size and license first, then the download. */
export function BenchmarkInstallPage({ benchmarkId }: { benchmarkId: string }) {
	const benchmarks = useQuery(benchmarksQueryOptions());
	const benchmark = benchmarks.data?.find(
		(candidate) => candidate.benchmark_id === benchmarkId,
	);
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="benchmark-install-title">
				<BackLink to="/knowledge-bases" label="Knowledge bases" />
				{benchmark && <InstallBody benchmark={benchmark} />}
			</section>
			{benchmarks.isPending && (
				<Loader size="page" motion="fill" label="Loading the benchmark" />
			)}
			{benchmarks.isError && (
				<Alert>
					{messageOf(benchmarks.error, "Could not load the benchmarks.")}
					<Button
						type="button"
						variant="quiet"
						onClick={() => void benchmarks.refetch()}
					>
						Try again
					</Button>
				</Alert>
			)}
			{benchmarks.isSuccess && !benchmark && (
				<EmptyState
					icon={FlagIcon}
					title="Benchmark not found"
					action={
						<Button asChild variant="secondary">
							<Link to="/knowledge-bases">
								Go to knowledge bases
								<ArrowRightIcon size={14} aria-hidden="true" />
							</Link>
						</Button>
					}
				>
					This server offers no benchmark with the id {benchmarkId}.
				</EmptyState>
			)}
		</div>
	);
}
