import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { benchmarksQueryOptions } from "@/features/benchmarks";
import type { KnowledgeBaseInfo } from "@/features/knowledge-bases";
import { useKnowledgeBases } from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
	DatabaseIcon,
	LayersIcon,
	ListIcon,
	PlayIcon,
	PlusIcon,
} from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/PageHeader";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { useTestsets } from "../api/testset-queries";
import type { TestsetsSearch } from "../model/testset-filters";
import { offeredBenchmarkTestsets } from "../model/testset-rows";
import { testsetStats } from "../model/testset-stats";
import type { TestsetSummary } from "../model/testset-types";
import { TestsetList } from "./TestsetList";

function TestsetStatTiles({
	testsets,
	knowledgeBases,
}: {
	testsets: TestsetSummary[];
	knowledgeBases: KnowledgeBaseInfo[];
}) {
	if (testsets.length === 0) return null;
	const stats = testsetStats(testsets, knowledgeBases);
	const withoutTestset = stats.knowledgeBases - stats.coveredKnowledgeBases;
	const needAttention = stats.total - stats.readyToRun;
	return (
		<StatTiles label="Test set totals">
			<StatTile
				icon={DatabaseIcon}
				label="Test sets"
				value={stats.total}
				note={`${formatInt(stats.bySource.generated)} by agent · ${formatInt(stats.bySource.user)} by you · ${formatInt(stats.bySource.benchmark)} from benchmarks · ${formatInt(stats.bySource.seed)} built in`}
			/>
			<StatTile icon={ListIcon} label="Cases" value={formatInt(stats.cases)} />
			<StatTile
				icon={LayersIcon}
				label="Knowledge bases covered"
				value={`${formatInt(stats.coveredKnowledgeBases)} / ${formatInt(stats.knowledgeBases)}`}
				note={
					withoutTestset > 0
						? `${formatInt(withoutTestset)} without a test set`
						: "Each one has a test set"
				}
			/>
			<StatTile
				icon={PlayIcon}
				label="Ready to run"
				value={formatInt(stats.readyToRun)}
				note={
					needAttention > 0
						? `${formatInt(needAttention)} ${needAttention === 1 ? "needs" : "need"} attention`
						: "Every test set can run"
				}
			/>
		</StatTiles>
	);
}

export function TestsetsPage({ search }: { search: TestsetsSearch }) {
	const navigate = useNavigate();
	const knowledgeBases = useKnowledgeBases();
	const testsets = useTestsets();
	const benchmarks = useQuery(benchmarksQueryOptions());
	const offers = offeredBenchmarkTestsets(
		benchmarks.data,
		(testsets.data ?? []).map((testset) => testset.testset_id),
	);
	const failed = knowledgeBases.isError
		? knowledgeBases
		: testsets.isError
			? testsets
			: null;

	return (
		<div className="workspace-section">
			<PageHeader
				icon={DatabaseIcon}
				title="Test sets"
				titleId="testsets-title"
				description="Test questions with expected answers. Experiments use them to score each architecture."
				actions={
					<Button asChild variant="primary">
						<Link to="/testsets/new">
							<PlusIcon size={14} aria-hidden="true" />
							New test set
						</Link>
					</Button>
				}
			/>
			{failed && (
				<Alert>
					<span>
						{messageOf(
							failed.error,
							knowledgeBases.isError
								? "Could not load knowledge bases."
								: "Could not load test sets.",
						)}
					</span>
					<Button
						type="button"
						variant="quiet"
						onClick={() => void failed.refetch()}
					>
						Try again
					</Button>
				</Alert>
			)}
			{!failed && (knowledgeBases.isPending || testsets.isPending) && (
				<TestsetList
					tableStatus="pending"
					testsets={[]}
					benchmarks={[]}
					offers={[]}
					knowledgeBases={[]}
					search={search}
					onSearchChange={() => {}}
				/>
			)}
			{knowledgeBases.isSuccess && testsets.isSuccess && (
				<>
					<TestsetStatTiles
						testsets={testsets.data}
						knowledgeBases={knowledgeBases.data}
					/>
					{knowledgeBases.data.length === 0 &&
					testsets.data.length === 0 &&
					offers.length === 0 ? (
						<EmptyState
							icon={LayersIcon}
							title="No knowledge base yet"
							action={
								<Button asChild variant="secondary">
									<Link to="/knowledge-bases/new">
										<PlusIcon size={14} aria-hidden="true" />
										Create a knowledge base
									</Link>
								</Button>
							}
						>
							Test sets are written for a knowledge base, and there is none yet.
							Create one first, then generate its questions here.
						</EmptyState>
					) : (
						<TestsetList
							tableStatus="success"
							testsets={testsets.data}
							benchmarks={benchmarks.data ?? []}
							offers={offers}
							knowledgeBases={knowledgeBases.data}
							search={search}
							onSearchChange={(next) =>
								void navigate({ to: "/testsets", search: next })
							}
						/>
					)}
				</>
			)}
		</div>
	);
}
