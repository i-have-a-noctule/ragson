import { Link } from "@tanstack/react-router";
import {
	CircleDashed,
	FlaskConical,
	Layers,
	List,
	PenLine,
	Sparkles,
	Upload,
} from "lucide-react";
import {
	displayNameOf,
	type KnowledgeBaseInfo,
	useKnowledgeBases,
} from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Panel, PanelGrid } from "@/shared/ui/Panel";
import { useDatasets } from "../api/dataset-queries";
import { NO_KNOWLEDGE_BASE_LABEL } from "../model/dataset-knowledge-bases";
import {
	type DatasetLane as DatasetLaneData,
	datasetLanes,
} from "../model/dataset-lanes";
import { nameWithinGroup } from "../model/dataset-names";
import type { DatasetSummary } from "../model/dataset-types";
import type { NewDatasetRequest } from "../model/new-dataset";
import { DatasetSourceTag } from "./DatasetSourceTag";

const countLabel = (count: number, noun: string) =>
	`${formatInt(count)} ${noun}${count === 1 ? "" : "s"}`;

type OpenNewDataset = (request: NewDatasetRequest) => void;

function LaneActions({
	knowledgeBaseId,
	onNewDataset,
}: {
	knowledgeBaseId: string;
	onNewDataset: OpenNewDataset;
}) {
	return (
		<div className="run-actions dataset-lane-actions">
			<Button asChild variant="secondary">
				<Link to="/datasets/generate" search={{ knowledgeBaseId }}>
					<Sparkles size={14} aria-hidden="true" />
					Generate
				</Link>
			</Button>
			<Button
				type="button"
				variant="quiet"
				onClick={() => onNewDataset({ knowledgeBaseId, method: "import" })}
			>
				<Upload size={14} aria-hidden="true" />
				Import CSV
			</Button>
			<Button
				type="button"
				variant="quiet"
				onClick={() => onNewDataset({ knowledgeBaseId, method: "empty" })}
			>
				<PenLine size={14} aria-hidden="true" />
				Write by hand
			</Button>
		</div>
	);
}

function DatasetPanel({
	dataset,
	knowledgeBaseName,
	knowledgeBaseId,
}: {
	dataset: DatasetSummary;
	knowledgeBaseName: string;
	knowledgeBaseId: string | null;
}) {
	const shortName = nameWithinGroup(
		dataset.name,
		knowledgeBaseId ? [knowledgeBaseName, knowledgeBaseId] : [],
	);
	return (
		<Panel
			icon={List}
			title={
				<Link
					className="dataset-panel-link"
					to="/datasets/$datasetId"
					params={{ datasetId: dataset.dataset_id }}
					title={shortName === dataset.name ? undefined : dataset.name}
				>
					{shortName}
				</Link>
			}
			titleId={`dataset-panel-${dataset.dataset_id}`}
			span={3}
			className="dataset-panel"
		>
			<div className="dataset-panel-count">
				<span className="mc-kpi">{formatInt(dataset.case_count)}</span>
				<span className="mc-sub">
					{dataset.case_count === 1 ? "case" : "cases"}
				</span>
			</div>
			<div className="dataset-panel-origin">
				<DatasetSourceTag source={dataset.source} />
				<span className="mc-sub">{knowledgeBaseName}</span>
			</div>
			{dataset.description && (
				<p className="mc-sub dataset-panel-description">
					{dataset.description}
				</p>
			)}
			<span className="mc-sub">
				Updated {formatDateTime(dataset.updated_at)}
			</span>
			{knowledgeBaseId && (
				<Button asChild variant="text" className="dataset-panel-run">
					<Link
						to="/experiments/new"
						search={{ knowledgeBaseId, datasetId: dataset.dataset_id }}
					>
						<FlaskConical size={14} aria-hidden="true" />
						Run experiment
					</Link>
				</Button>
			)}
		</Panel>
	);
}

function DatasetLane({
	lane,
	knowledgeBase,
	onNewDataset,
}: {
	lane: DatasetLaneData;
	knowledgeBase: KnowledgeBaseInfo | undefined;
	onNewDataset: OpenNewDataset;
}) {
	const laneKey = lane.knowledgeBaseId ?? "unassigned";
	const titleId = `dataset-lane-${laneKey}`;
	const title = knowledgeBase
		? displayNameOf(knowledgeBase)
		: NO_KNOWLEDGE_BASE_LABEL;
	return (
		<section className="dataset-lane" aria-labelledby={titleId}>
			<div className="dataset-lane-head">
				<div className="dataset-lane-title">
					<h2 className="block-title" id={titleId}>
						<Layers className="title-icon" aria-hidden="true" />
						{title}
					</h2>
					{lane.datasets.length > 0 && (
						<>
							<span className="tag">
								{countLabel(lane.datasets.length, "dataset")}
							</span>
							<span className="tag">{countLabel(lane.caseCount, "case")}</span>
						</>
					)}
				</div>
				{lane.knowledgeBaseId && (
					<LaneActions
						knowledgeBaseId={lane.knowledgeBaseId}
						onNewDataset={onNewDataset}
					/>
				)}
			</div>
			{knowledgeBase && !knowledgeBase.ingested && (
				<p className="hint dataset-lane-readiness">
					No index: experiments cannot run yet.{" "}
					{knowledgeBase.origin === "built_in" ? (
						<Link to="/knowledge-bases">See knowledge bases</Link>
					) : (
						<Link
							to="/knowledge-bases/new"
							search={{ knowledgeBaseId: knowledgeBase.id, step: "chunking" }}
						>
							Build index
						</Link>
					)}
				</p>
			)}
			{!lane.knowledgeBaseId && (
				<p className="hint">
					Not linked to a knowledge base on this server. Open one to assign it
					before running it in an experiment.
				</p>
			)}
			<PanelGrid>
				{lane.datasets.length === 0 ? (
					<Panel
						icon={CircleDashed}
						title="No dataset yet"
						titleId={`${titleId}-empty`}
						span={6}
					>
						<p className="mc-sub dataset-panel-description">
							Experiments cannot run on this knowledge base until it has one.
							Generate one with an agent, import a CSV, or write the cases by
							hand.
						</p>
					</Panel>
				) : (
					lane.datasets.map((dataset) => (
						<DatasetPanel
							key={dataset.dataset_id}
							dataset={dataset}
							knowledgeBaseName={title}
							knowledgeBaseId={lane.knowledgeBaseId}
						/>
					))
				)}
			</PanelGrid>
		</section>
	);
}

export function DatasetLanes({
	onNewDataset,
}: {
	onNewDataset: OpenNewDataset;
}) {
	const knowledgeBases = useKnowledgeBases();
	const datasets = useDatasets();

	if (knowledgeBases.isPending || datasets.isPending)
		return (
			<div className="knowledge-base-lanes" aria-busy="true">
				<span className="skeleton knowledge-base-lane-skeleton" />
				<span className="skeleton knowledge-base-lane-skeleton" />
			</div>
		);
	if (knowledgeBases.isError || datasets.isError) {
		const failed = knowledgeBases.isError ? knowledgeBases : datasets;
		return (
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
		);
	}

	const lanes = datasetLanes(
		knowledgeBases.data.map((knowledgeBase) => knowledgeBase.id),
		datasets.data,
	);
	if (lanes.length === 0)
		return (
			<div className="history-empty">
				<p>
					Datasets are written for a knowledge base, and there is none yet.
					Create one first, then generate its questions here.
				</p>
				<Button asChild variant="secondary">
					<Link to="/knowledge-bases/new">Create a knowledge base</Link>
				</Button>
			</div>
		);
	return (
		<div className="dataset-lanes">
			{lanes.map((lane) => (
				<DatasetLane
					key={lane.knowledgeBaseId ?? "unassigned"}
					lane={lane}
					onNewDataset={onNewDataset}
					knowledgeBase={knowledgeBases.data.find(
						(knowledgeBase) => knowledgeBase.id === lane.knowledgeBaseId,
					)}
				/>
			))}
		</div>
	);
}
