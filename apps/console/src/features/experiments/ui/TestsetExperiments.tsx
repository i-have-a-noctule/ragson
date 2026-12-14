import {
	type StrategyDirectory,
	strategyLabelOf,
	useStrategyDirectory,
} from "@/features/strategies";
import { messageOf } from "@/shared/api/api-error";
import { formatDate, formatDateTime, formatInt } from "@/shared/lib/format";
import {
	DataTable,
	type DataTableColumn,
	DataTableRowLink,
} from "@/shared/ui/DataTable";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
	ActivityIcon,
	ClockIcon,
	FlaskIcon,
	UsersIcon,
} from "@/shared/ui/icons";
import { StatusPill } from "@/shared/ui/StatusPill";
import { useExperiments } from "../api/experiment-queries";
import { contendersSummary } from "../model/contender-summary";
import { EXPERIMENT_STATUS_PILLS } from "../model/experiment-status";
import type { ExperimentSummary } from "../model/experiment-types";

const columnsFor = (
	directory: StrategyDirectory,
	testsetId: string,
): DataTableColumn<ExperimentSummary>[] => [
	{
		id: "name",
		header: "Experiment",
		icon: FlaskIcon,
		fill: true,
		sortValue: (experiment) => experiment.name,
		cell: (experiment) => (
			<span className="data-table-name" title={experiment.name}>
				<DataTableRowLink
					to="/experiments/$experimentId"
					params={{ experimentId: experiment.experiment_id }}
					search={{ fromTestset: testsetId }}
				>
					{experiment.name}
				</DataTableRowLink>
			</span>
		),
	},
	{
		id: "contenders",
		header: "Contenders",
		icon: UsersIcon,
		cell: (experiment) => {
			const summary = contendersSummary(experiment, (strategy) =>
				strategyLabelOf(directory, strategy),
			);
			return (
				<span className="data-table-muted" title={summary}>
					{summary}
				</span>
			);
		},
	},
	{
		id: "status",
		header: "Status",
		icon: ActivityIcon,
		sortValue: (experiment) => EXPERIMENT_STATUS_PILLS[experiment.status].label,
		cell: (experiment) => {
			const statusPill = EXPERIMENT_STATUS_PILLS[experiment.status];
			return <StatusPill status={statusPill.status} label={statusPill.label} />;
		},
	},
	{
		id: "created",
		header: "Created",
		icon: ClockIcon,
		align: "end",
		sortValue: (experiment) => experiment.created_at,
		cell: (experiment) => (
			<span
				className="data-table-muted"
				title={formatDateTime(experiment.created_at)}
			>
				{formatDate(experiment.created_at)}
			</span>
		),
	},
];

/** The saved experiments that ran on one testset, for the Experiments tab of that testset. */
export function TestsetExperiments({ testsetId }: { testsetId: string }) {
	const experimentsQuery = useExperiments();
	const directory = useStrategyDirectory();
	const experiments = experimentsQuery.data?.filter(
		(experiment) => experiment.testset_id === testsetId,
	);
	return (
		<DataTable
			label="Experiments on this test set"
			columns={columnsFor(directory, testsetId)}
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
			toolbar={
				<span>Each experiment compared its architectures on these cases.</span>
			}
			summary={
				experiments &&
				`${formatInt(experiments.length)} ${experiments.length === 1 ? "experiment" : "experiments"}`
			}
			empty={
				<EmptyState icon={FlaskIcon} title="No experiment on this test set yet">
					An experiment compares architectures on these cases. Start one with
					Run experiment above.
				</EmptyState>
			}
		/>
	);
}
