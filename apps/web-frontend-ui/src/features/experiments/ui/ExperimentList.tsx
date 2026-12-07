import { useNavigate } from "@tanstack/react-router";
import {
	Activity,
	Clock,
	Database,
	FlaskConical,
	GitCompare,
	Layers,
	SlidersHorizontal,
} from "lucide-react";
import { strategyInfo } from "@/features/strategies";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import {
	DataTable,
	type DataTableColumn,
	DataTableRowLink,
} from "@/shared/ui/DataTable";
import { EmptyState } from "@/shared/ui/EmptyState";
import { StatusPill } from "@/shared/ui/StatusPill";
import { useExperiments } from "../api/experiment-queries";
import { comparisonPair } from "../model/experiment-comparison-pair";
import { EXPERIMENT_STATUS_PILLS } from "../model/experiment-status";
import type { ExperimentSummary } from "../model/experiment-types";

const architecturesOf = (experiment: ExperimentSummary) =>
	experiment.strategies
		.map((strategy) => strategyInfo(strategy).shortLabel)
		.join(", ");

const COLUMNS: DataTableColumn<ExperimentSummary>[] = [
	{
		id: "name",
		header: "Experiment",
		icon: FlaskConical,
		sortValue: (experiment) => experiment.name,
		cell: (experiment) => (
			<span className="data-table-name">
				<DataTableRowLink
					to="/experiments/$experimentId"
					params={{ experimentId: experiment.experiment_id }}
				>
					{experiment.name}
				</DataTableRowLink>
			</span>
		),
	},
	{
		id: "knowledge-base",
		header: "Knowledge base",
		icon: Layers,
		sortValue: (experiment) => experiment.knowledge_base_id ?? null,
		cell: (experiment) =>
			experiment.knowledge_base_id ?? (
				<span className="data-table-muted">Not recorded</span>
			),
	},
	{
		id: "dataset",
		header: "Dataset",
		icon: Database,
		sortValue: (experiment) => experiment.dataset_name ?? experiment.dataset_id,
		cell: (experiment) => experiment.dataset_name ?? experiment.dataset_id,
	},
	{
		id: "architectures",
		header: "Architectures",
		icon: SlidersHorizontal,
		sortValue: architecturesOf,
		cell: (experiment) => (
			<span className="data-table-muted">{architecturesOf(experiment)}</span>
		),
	},
	{
		id: "status",
		header: "Status",
		icon: Activity,
		sortValue: (experiment) => EXPERIMENT_STATUS_PILLS[experiment.status].label,
		cell: (experiment) => {
			const statusPill = EXPERIMENT_STATUS_PILLS[experiment.status];
			return <StatusPill status={statusPill.status} label={statusPill.label} />;
		},
	},
	{
		id: "created",
		header: "Created",
		icon: Clock,
		align: "end",
		sortValue: (experiment) => experiment.created_at,
		cell: (experiment) => (
			<span className="data-table-muted">
				{formatDateTime(experiment.created_at)}
			</span>
		),
	},
];

/** The saved experiments: the official data table, where two selected experiments open their comparison. */
export function ExperimentList() {
	const experimentsQuery = useExperiments();
	const navigate = useNavigate();
	const experiments = experimentsQuery.data;
	return (
		<DataTable
			label="Saved experiments"
			columns={COLUMNS}
			rows={experiments}
			rowKey={(experiment) => experiment.experiment_id}
			rowLabel={(experiment) => experiment.name}
			status={experimentsQuery.status}
			errorMessage={messageOf(
				experimentsQuery.error,
				"Could not load experiments.",
			)}
			onRetry={() => void experimentsQuery.refetch()}
			initialSort={{ columnId: "created", direction: "descending" }}
			toolbar={<span>Select two experiments to compare their scores.</span>}
			summary={
				experiments &&
				`${formatInt(experiments.length)} ${experiments.length === 1 ? "experiment" : "experiments"}`
			}
			empty={
				<EmptyState icon={FlaskConical} title="No experiments yet">
					Create one to compare architectures on a dataset. New experiment is at
					the top of this screen.
				</EmptyState>
			}
			selection={{
				actions: (selected) => {
					const pair = comparisonPair(selected);
					return (
						<Button
							type="button"
							variant="secondary"
							disabled={!pair}
							title={pair ? undefined : "Select exactly two experiments"}
							onClick={() =>
								pair &&
								void navigate({
									to: "/experiments/$experimentId",
									params: { experimentId: pair.experimentId },
									search: { baseline: pair.baselineExperimentId },
								})
							}
						>
							<GitCompare size={14} aria-hidden="true" />
							Compare
						</Button>
					);
				},
			}}
		/>
	);
}
