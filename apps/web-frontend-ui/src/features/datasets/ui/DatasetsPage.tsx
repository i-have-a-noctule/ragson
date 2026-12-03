import { Link, useNavigate } from "@tanstack/react-router";
import { Database, Layers, List, Plus, Sparkles } from "lucide-react";
import { useState } from "react";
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
import { useDatasets } from "../api/dataset-queries";
import { datasetStats } from "../model/dataset-stats";
import type { DatasetsSearch } from "../model/dataset-tabs";
import type { DatasetSummary } from "../model/dataset-types";
import {
	DEFAULT_NEW_DATASET_METHOD,
	type NewDatasetRequest,
} from "../model/new-dataset";
import { DatasetKnowledgeBaseChooser } from "./DatasetKnowledgeBaseChooser";
import { DatasetSourceTabs } from "./DatasetSourceTabs";
import { NewDatasetDrawer } from "./NewDatasetDrawer";

function DatasetStatTiles({ datasets }: { datasets: DatasetSummary[] }) {
	if (datasets.length === 0) return null;
	const stats = datasetStats(datasets);
	return (
		<PanelGrid>
			<StatTile icon={Database} label="Datasets" value={stats.total} />
			<StatTile icon={List} label="Cases" value={formatInt(stats.cases)} />
			<StatTile icon={Sparkles} label="Generated" value={stats.generated} />
		</PanelGrid>
	);
}

function DatasetsSkeleton() {
	return (
		<div className="models-tabs" aria-busy="true">
			<span className="skeleton models-tabs-skeleton" />
			<span className="skeleton models-panel-skeleton" />
		</div>
	);
}

export function DatasetsPage({ search }: { search: DatasetsSearch }) {
	const navigate = useNavigate();
	const knowledgeBases = useKnowledgeBases();
	const datasets = useDatasets();
	const [request, setRequest] = useState<NewDatasetRequest | null>(null);
	const show = (next: DatasetsSearch) =>
		void navigate({
			to: "/datasets",
			search: { source: search.source, ...next },
		});
	const failed = knowledgeBases.isError
		? knowledgeBases
		: datasets.isError
			? datasets
			: null;
	const choosingFor = datasets.data?.find(
		(dataset) => dataset.dataset_id === search.knowledgeBaseFor,
	);

	return (
		<div className="workspace-section">
			<PageHeader
				icon={Database}
				title="Datasets"
				titleId="datasets-title"
				description="Questions with their expected answers, grouped by the knowledge base they are about. Run them in Experiments to compare architectures."
				actions={
					<Button
						type="button"
						variant="primary"
						onClick={() =>
							setRequest({
								knowledgeBaseId: null,
								method: DEFAULT_NEW_DATASET_METHOD,
							})
						}
					>
						<Plus size={14} aria-hidden="true" />
						New dataset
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
								: "Could not load datasets.",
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
			{!failed && (knowledgeBases.isPending || datasets.isPending) && (
				<DatasetsSkeleton />
			)}
			{knowledgeBases.isSuccess && datasets.isSuccess && (
				<>
					<DatasetStatTiles datasets={datasets.data} />
					{knowledgeBases.data.length === 0 && datasets.data.length === 0 ? (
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
							Datasets are written for a knowledge base, and there is none yet.
							Create one first, then generate its questions here.
						</EmptyState>
					) : (
						<DatasetSourceTabs
							datasets={datasets.data}
							knowledgeBases={knowledgeBases.data}
							tab={search.source ?? "all"}
							onTabChange={(source) => show({ source })}
							onChooseKnowledgeBase={(datasetId) =>
								show({ knowledgeBaseFor: datasetId })
							}
						/>
					)}
				</>
			)}

			<SideDrawer
				isOpen={choosingFor !== undefined}
				title="Knowledge base"
				onClose={() => show({})}
			>
				{choosingFor && (
					<DatasetKnowledgeBaseChooser
						key={choosingFor.dataset_id}
						dataset={choosingFor}
						onCancel={() => show({})}
						onSaved={() => show({})}
					/>
				)}
			</SideDrawer>
			<NewDatasetDrawer request={request} onClose={() => setRequest(null)} />
		</div>
	);
}
