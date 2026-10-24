import { Link } from "@tanstack/react-router";
import { PenLine, Sparkles, Upload } from "lucide-react";
import {
	displayNameOf,
	type KnowledgeBaseInfo,
	useKnowledgeBases,
} from "@/features/knowledge-bases";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import { useDatasets } from "../api/dataset-queries";
import { NO_KNOWLEDGE_BASE_LABEL } from "../model/dataset-knowledge-bases";
import {
	type DatasetLane as DatasetLaneData,
	datasetLanes,
} from "../model/dataset-lanes";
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
			<Button asChild variant="quiet">
				<Link to="/datasets/generate" search={{ knowledgeBaseId }}>
					<Sparkles size={14} aria-hidden="true" />
					Generate
				</Link>
			</Button>
			<Button
				type="button"
				variant="text"
				onClick={() => onNewDataset({ knowledgeBaseId, method: "import" })}
			>
				<Upload size={14} aria-hidden="true" />
				Import CSV
			</Button>
			<Button
				type="button"
				variant="text"
				onClick={() => onNewDataset({ knowledgeBaseId, method: "empty" })}
			>
				<PenLine size={14} aria-hidden="true" />
				Write by hand
			</Button>
		</div>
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
	const titleId = `dataset-lane-${lane.knowledgeBaseId ?? "unassigned"}`;
	const title = knowledgeBase
		? displayNameOf(knowledgeBase)
		: NO_KNOWLEDGE_BASE_LABEL;
	return (
		<section className="knowledge-base-lane" aria-labelledby={titleId}>
			<div className="knowledge-base-lane-head">
				<div className="knowledge-base-lane-title">
					<h2 className="block-title" id={titleId}>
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
			{lane.datasets.length === 0 ? (
				<p className="hint">
					No dataset yet, so experiments cannot run on this knowledge base.
					Generate one with an agent, import a CSV, or write the cases by hand.
				</p>
			) : (
				<>
					{!lane.knowledgeBaseId && (
						<p className="hint">
							Not linked to a knowledge base on this server. Open one to assign
							it before running it in an experiment.
						</p>
					)}
					<Table
						className="history-table"
						containerClassName="table-scroll-capped"
					>
						<caption className="sr-only">
							Datasets for {title}, with their case count, source and last
							update
						</caption>
						<TableHeader>
							<TableRow>
								<TableHead scope="col">Name</TableHead>
								<TableHead scope="col">Cases</TableHead>
								<TableHead scope="col">Source</TableHead>
								<TableHead scope="col">Updated</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{lane.datasets.map((dataset) => (
								<TableRow key={dataset.dataset_id}>
									<TableHead scope="row" className="history-question">
										<Button asChild variant="link">
											<Link
												to="/datasets/$datasetId"
												params={{ datasetId: dataset.dataset_id }}
											>
												{dataset.name}
											</Link>
										</Button>
										{dataset.description && (
											<span className="hint">{dataset.description}</span>
										)}
									</TableHead>
									<TableCell>{formatInt(dataset.case_count)}</TableCell>
									<TableCell>
										<DatasetSourceTag source={dataset.source} />
									</TableCell>
									<TableCell className="history-when">
										{formatDateTime(dataset.updated_at)}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</>
			)}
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
				<Button asChild variant="link">
					<Link to="/knowledge-bases/new">Create a knowledge base</Link>
				</Button>
			</div>
		);
	return (
		<div className="knowledge-base-lanes">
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
