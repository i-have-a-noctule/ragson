import { Link, useNavigate } from "@tanstack/react-router";
import { Database, Layers, List, Plus, Sparkles } from "lucide-react";
import { useKnowledgeBases } from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageHeader } from "@/shared/ui/PageHeader";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { useTestsets } from "../api/testset-queries";
import type { TestsetsSearch } from "../model/testset-filters";
import { testsetStats } from "../model/testset-stats";
import type { TestsetSummary } from "../model/testset-types";
import { TestsetList } from "./TestsetList";

function TestsetStatTiles({ testsets }: { testsets: TestsetSummary[] }) {
	if (testsets.length === 0) return null;
	const stats = testsetStats(testsets);
	return (
		<StatTiles label="Testset totals">
			<StatTile icon={Database} label="Testsets" value={stats.total} />
			<StatTile icon={List} label="Cases" value={formatInt(stats.cases)} />
			<StatTile icon={Sparkles} label="Generated" value={stats.generated} />
		</StatTiles>
	);
}

function TestsetsSkeleton() {
	return (
		<div className="models-tabs" aria-busy="true">
			<span className="skeleton models-tabs-skeleton" />
			<span className="skeleton models-panel-skeleton" />
		</div>
	);
}

export function TestsetsPage({ search }: { search: TestsetsSearch }) {
	const navigate = useNavigate();
	const knowledgeBases = useKnowledgeBases();
	const testsets = useTestsets();
	const failed = knowledgeBases.isError
		? knowledgeBases
		: testsets.isError
			? testsets
			: null;

	return (
		<div className="workspace-section">
			<PageHeader
				icon={Database}
				title="Testsets"
				titleId="testsets-title"
				description="Test questions with expected answers. Experiments use them to score each architecture."
				actions={
					<Button asChild variant="primary">
						<Link to="/testsets/new">
							<Plus size={14} aria-hidden="true" />
							New testset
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
								: "Could not load testsets.",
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
				<TestsetsSkeleton />
			)}
			{knowledgeBases.isSuccess && testsets.isSuccess && (
				<>
					<TestsetStatTiles testsets={testsets.data} />
					{knowledgeBases.data.length === 0 && testsets.data.length === 0 ? (
						<EmptyState
							icon={Layers}
							title="No knowledge base yet"
							action={
								<Button asChild variant="secondary">
									<Link to="/knowledge-bases/new">
										<Plus size={14} aria-hidden="true" />
										Create a knowledge base
									</Link>
								</Button>
							}
						>
							Testsets are written for a knowledge base, and there is none yet.
							Create one first, then generate its questions here.
						</EmptyState>
					) : (
						<TestsetList
							testsets={testsets.data}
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
