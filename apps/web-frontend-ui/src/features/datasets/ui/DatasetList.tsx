import { Link } from "@tanstack/react-router";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { useDatasets } from "../api/dataset-queries";
import type { DatasetSource } from "../model/dataset-types";

const SOURCE_LABELS: Record<DatasetSource, string> = {
	seed: "Seed file",
	user: "Created here",
};

export function DatasetList() {
	const datasetsQuery = useDatasets();
	if (datasetsQuery.isPending)
		return <span className="skeleton skeleton-node" />;
	if (datasetsQuery.isError) {
		return (
			<Alert>
				<span>
					{messageOf(datasetsQuery.error, "Could not load datasets.")}
				</span>
				<button
					type="button"
					className="btn btn-quiet"
					onClick={() => void datasetsQuery.refetch()}
				>
					Try again
				</button>
			</Alert>
		);
	}
	const datasets = datasetsQuery.data;
	if (datasets.length === 0) {
		return (
			<div className="history-empty">
				<p>No datasets yet. Create one or import a JSON file.</p>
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
			<div className="table-scroll">
				<table className="scoreboard history-table">
					<caption className="sr-only">
						Datasets with their knowledge bases, case counts and sources
					</caption>
					<thead>
						<tr>
							<th scope="col">Name</th>
							<th scope="col">Knowledge bases</th>
							<th scope="col">Cases</th>
							<th scope="col">Source</th>
							<th scope="col">Updated</th>
						</tr>
					</thead>
					<tbody>
						{datasets.map((dataset) => (
							<tr key={dataset.dataset_id}>
								<th scope="row" className="history-question">
									<Link
										className="btn btn-link"
										to="/datasets/$datasetId"
										params={{ datasetId: dataset.dataset_id }}
									>
										{dataset.name}
									</Link>
									{dataset.description && (
										<span className="hint">{dataset.description}</span>
									)}
								</th>
								<td>
									{dataset.knowledge_base_ids.length ? (
										<span className="history-strategies">
											{dataset.knowledge_base_ids.join(", ")}
										</span>
									) : (
										<span className="muted">Not assigned</span>
									)}
								</td>
								<td>{formatInt(dataset.case_count)}</td>
								<td>
									<span className="tag">{SOURCE_LABELS[dataset.source]}</span>
								</td>
								<td className="history-when">
									{formatDateTime(dataset.updated_at)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
}
