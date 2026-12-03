import { Link } from "@tanstack/react-router";
import {
	Activity,
	Clock,
	Database,
	FlaskConical,
	Layers,
	SlidersHorizontal,
	Tag,
} from "lucide-react";
import type { ReactNode } from "react";
import { strategyInfo } from "@/features/strategies";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Panel } from "@/shared/ui/Panel";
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

function ExperimentListPanel({
	aside,
	children,
}: {
	aside?: ReactNode;
	children: ReactNode;
}) {
	return (
		<Panel
			icon={FlaskConical}
			title="Saved experiments"
			titleId="experiment-list-title"
			aside={aside}
		>
			{children}
		</Panel>
	);
}

/** The saved experiments as a full-width panel of a `PanelGrid`. */
export function ExperimentList() {
	const experimentsQuery = useExperiments();
	if (experimentsQuery.isPending)
		return (
			<ExperimentListPanel>
				<span className="skeleton skeleton-node" />
			</ExperimentListPanel>
		);
	if (experimentsQuery.isError) {
		return (
			<ExperimentListPanel>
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
			</ExperimentListPanel>
		);
	}
	const experiments = experimentsQuery.data;
	if (experiments.length === 0) {
		return (
			<ExperimentListPanel>
				<p className="hint">
					No experiments yet. Create one to compare architectures on a dataset.
				</p>
			</ExperimentListPanel>
		);
	}
	return (
		<ExperimentListPanel
			aside={
				<p className="hint">
					{formatInt(experiments.length)} most recent, newest first.
				</p>
			}
		>
			<Table className="history-table" containerClassName="table-scroll-capped">
				<caption className="sr-only">
					Experiments with their knowledge base, dataset, architectures and
					status
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col" icon={Tag}>
							Name
						</TableHead>
						<TableHead scope="col" icon={Layers}>
							Knowledge base
						</TableHead>
						<TableHead scope="col" icon={Database}>
							Dataset
						</TableHead>
						<TableHead scope="col" icon={SlidersHorizontal}>
							Architectures
						</TableHead>
						<TableHead scope="col" icon={Activity}>
							Status
						</TableHead>
						<TableHead scope="col" icon={Clock}>
							Created
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{experiments.map((experiment) => {
						const statusPill = EXPERIMENT_STATUS_PILLS[experiment.status];
						return (
							<TableRow key={experiment.experiment_id}>
								<TableHead scope="row" className="history-question">
									<Button asChild variant="text">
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
		</ExperimentListPanel>
	);
}
