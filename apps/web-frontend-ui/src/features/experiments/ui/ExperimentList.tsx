import { Link } from "@tanstack/react-router";
import { strategyInfo } from "@/features/strategies";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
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
				<Button
					type="button"
					variant="quiet"
					onClick={() => void experimentsQuery.refetch()}
				>
					Try again
				</Button>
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
			<Table className="history-table" containerClassName="table-scroll-capped">
				<caption className="sr-only">
					Experiments with their knowledge base, dataset, architectures and
					status
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col">Name</TableHead>
						<TableHead scope="col">Knowledge base</TableHead>
						<TableHead scope="col">Dataset</TableHead>
						<TableHead scope="col">Architectures</TableHead>
						<TableHead scope="col">Status</TableHead>
						<TableHead scope="col">Created</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{experiments.map((experiment) => {
						const statusPill = EXPERIMENT_STATUS_PILLS[experiment.status];
						return (
							<TableRow key={experiment.experiment_id}>
								<TableHead scope="row" className="history-question">
									<Button asChild variant="link">
										<Link
											to="/experiments/$experimentId"
											params={{ experimentId: experiment.experiment_id }}
										>
											{experiment.name}
										</Link>
									</Button>
								</TableHead>
								<TableCell>
									{experiment.knowledge_base_id ?? (
										<span className="muted">Not recorded</span>
									)}
								</TableCell>
								<TableCell>
									{experiment.dataset_name ?? experiment.dataset_id}
								</TableCell>
								<TableCell>
									<span className="history-strategies">
										{experiment.strategies
											.map((strategy) => strategyInfo(strategy).shortLabel)
											.join(", ")}
									</span>
								</TableCell>
								<TableCell>
									<StatusPill
										status={statusPill.status}
										label={statusPill.label}
									/>
								</TableCell>
								<TableCell className="history-when">
									{formatDateTime(experiment.created_at)}
								</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
		</section>
	);
}
