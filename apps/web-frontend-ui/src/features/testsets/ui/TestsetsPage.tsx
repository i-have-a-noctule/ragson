import { Link, useNavigate } from "@tanstack/react-router";
import { Database, Layers, List, Plus, Sparkles } from "lucide-react";
import { useKnowledgeBases } from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageHeader } from "@/shared/ui/PageHeader";
import { PanelGrid } from "@/shared/ui/Panel";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import { StatTile } from "@/shared/ui/StatTile";
import { useTestsets } from "../api/testset-queries";
import { testsetStats } from "../model/testset-stats";
import type { TestsetsSearch } from "../model/testset-tabs";
import type { TestsetSummary } from "../model/testset-types";
import { TestsetKnowledgeBaseChooser } from "./TestsetKnowledgeBaseChooser";
import { TestsetSourceTabs } from "./TestsetSourceTabs";

function TestsetStatTiles({ testsets }: { testsets: TestsetSummary[] }) {
	if (testsets.length === 0) return null;
	const stats = testsetStats(testsets);
	return (
		<PanelGrid>
			<StatTile icon={Database} label="Testsets" value={stats.total} />
			<StatTile icon={List} label="Cases" value={formatInt(stats.cases)} />
			<StatTile icon={Sparkles} label="Generated" value={stats.generated} />
		</PanelGrid>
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
	const show = (next: TestsetsSearch) =>
		void navigate({
			to: "/testsets",
			search: { source: search.source, ...next },
		});
	const failed = knowledgeBases.isError
		? knowledgeBases
		: testsets.isError
			? testsets
			: null;
	const choosingFor = testsets.data?.find(
		(testset) => testset.testset_id === search.knowledgeBaseFor,
	);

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
						<TestsetSourceTabs
							testsets={testsets.data}
							knowledgeBases={knowledgeBases.data}
							tab={search.source ?? "all"}
							onTabChange={(source) => show({ source })}
							onChooseKnowledgeBase={(testsetId) =>
								show({ knowledgeBaseFor: testsetId })
							}
						/>
					)}
				</>
			)}

			<SideDrawer
				isOpen={choosingFor !== undefined}
				title="Choose knowledge base"
				description={choosingFor?.name}
				onClose={() => show({})}
			>
				{choosingFor && (
					<TestsetKnowledgeBaseChooser
						key={choosingFor.testset_id}
						testset={choosingFor}
						onCancel={() => show({})}
						onSaved={() => show({})}
					/>
				)}
			</SideDrawer>
		</div>
	);
}
