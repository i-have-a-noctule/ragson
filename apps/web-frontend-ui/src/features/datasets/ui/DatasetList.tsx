import { Link } from "@tanstack/react-router";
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
import { knowledgeBaseLabel } from "../model/dataset-knowledge-bases";
import { DatasetSourceTag } from "./DatasetSourceTag";

export type DatasetPanel = "import" | "create";

export function DatasetList({
	onOpenPanel,
}: {
	onOpenPanel: (panel: DatasetPanel) => void;
}) {
	const datasetsQuery = useDatasets();
	if (datasetsQuery.isPending)
		return <span className="skeleton skeleton-node" />;
	if (datasetsQuery.isError) {
		return (
			<Alert>
				<span>
					{messageOf(datasetsQuery.error, "Could not load datasets.")}
				</span>
				<Button
					type="button"
					variant="quiet"
					onClick={() => void datasetsQuery.refetch()}
				>
					Try again
				</Button>
			</Alert>
		);
	}
	const datasets = datasetsQuery.data;
	if (datasets.length === 0) {
		return (
			<div className="history-empty">
				<p>
					No datasets yet. Let an agent write one from a knowledge base, import
					a file, or start an empty one.
				</p>
				<div className="run-actions">
					<Button asChild variant="link">
						<Link to="/datasets/generate">Generate with an agent</Link>
					</Button>
					<Button
						type="button"
						variant="quiet"
						onClick={() => onOpenPanel("import")}
					>
						Import CSV or JSON
					</Button>
					<Button
						type="button"
						variant="quiet"
						onClick={() => onOpenPanel("create")}
					>
						New empty dataset
					</Button>
				</div>
			</div>
		);
	}
	return (
		<section className="block" aria-labelledby="dataset-list-title">
			<div className="block-head">
				<h2 className="block-title" id="dataset-list-title">
					Saved datasets
				</h2>
				<p className="hint">
					{datasets.length === 1
						? "1 dataset"
						: `${formatInt(datasets.length)} datasets`}
					, sorted by name.
				</p>
			</div>
			<Table className="history-table" containerClassName="table-scroll-capped">
				<caption className="sr-only">
					Datasets with their knowledge base, case count and source
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col">Name</TableHead>
						<TableHead scope="col">Knowledge base</TableHead>
						<TableHead scope="col">Cases</TableHead>
						<TableHead scope="col">Source</TableHead>
						<TableHead scope="col">Updated</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{datasets.map((dataset) => (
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
							<TableCell>
								{dataset.knowledge_base_ids.length ? (
									<span
										className="history-strategies"
										title={dataset.knowledge_base_ids.join(", ")}
									>
										{knowledgeBaseLabel(dataset.knowledge_base_ids)}
									</span>
								) : (
									<span className="muted">Not assigned</span>
								)}
							</TableCell>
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
		</section>
	);
}
