import { Link } from "@tanstack/react-router";
import { strategyInfo } from "@/features/strategies";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { StatusPill } from "@/shared/ui/StatusPill";
import { useExperiments } from "../api/experiment-queries";
import { EXPERIMENT_STATUS_PILLS } from "../model/experiment-status";

export function ExperimentList() {
	const experimentsQuery = useExperiments();
	if (experimentsQuery.isPending)
		return <span className="skeleton skeleton-node" />;
	if (experimentsQuery.isError) {
		return (
			<Alert>
				<span>
					{messageOf(experimentsQuery.error, "Could not load experiments.")}
				</span>
				<button
					type="button"
					className="btn btn-quiet"
					onClick={() => void experimentsQuery.refetch()}
				>
					Try again
				</button>
			</Alert>
		);
	}
	const experiments = experimentsQuery.data;
	if (experiments.length === 0) {
		return (
			<div className="history-empty">
				<p>
					No experiments yet. Create one to compare architectures on a dataset.
				</p>
			</div>
		);
	}
	return (
		<section className="block" aria-labelledby="experiment-list-title">
			<div className="block-head">
				<h2 className="block-title" id="experiment-list-title">
					Saved experiments
				</h2>
				<p className="hint">
					{formatInt(experiments.length)} most recent, newest first.
				</p>
			</div>
			<div className="table-scroll">
				<table className="scoreboard history-table">
					<caption className="sr-only">
						Experiments with their knowledge base, dataset, architectures and
						status
					</caption>
					<thead>
						<tr>
							<th scope="col">Name</th>
							<th scope="col">Knowledge base</th>
							<th scope="col">Dataset</th>
							<th scope="col">Architectures</th>
							<th scope="col">Status</th>
							<th scope="col">Created</th>
						</tr>
					</thead>
					<tbody>
						{experiments.map((experiment) => {
							const statusPill = EXPERIMENT_STATUS_PILLS[experiment.status];
							return (
								<tr key={experiment.experiment_id}>
									<th scope="row" className="history-question">
										<Link
											className="btn btn-link"
											to="/experiments/$experimentId"
											params={{ experimentId: experiment.experiment_id }}
										>
											{experiment.name}
										</Link>
									</th>
									<td>
										{experiment.knowledge_base_id ?? (
											<span className="muted">Not recorded</span>
										)}
									</td>
									<td>{experiment.dataset_name ?? experiment.dataset_id}</td>
									<td>
										<span className="history-strategies">
											{experiment.strategies
												.map((strategy) => strategyInfo(strategy).shortLabel)
												.join(", ")}
										</span>
									</td>
									<td>
										<StatusPill
											status={statusPill.status}
											label={statusPill.label}
										/>
									</td>
									<td className="history-when">
										{formatDateTime(experiment.created_at)}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</section>
	);
}
