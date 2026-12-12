import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { displayNameOf, useKnowledgeBases } from "@/features/knowledge-bases";
import {
	type StrategyDirectory,
	strategyLabelOf,
	useStrategyDirectory,
} from "@/features/strategies";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { formatDate, formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	DataTable,
	type DataTableColumn,
	DataTableRowLink,
} from "@/shared/ui/DataTable";
import { EmptyState } from "@/shared/ui/EmptyState";
import {
	ActivityIcon,
	ClockIcon,
	DatabaseIcon,
	FlaskIcon,
	GitCompareIcon,
	LayersIcon,
	PlusIcon,
	TrashIcon,
	UsersIcon,
} from "@/shared/ui/icons";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { useDeleteExperiments } from "../api/experiment-mutations";
import { useExperiments } from "../api/experiment-queries";
import { contendersSummary } from "../model/contender-summary";
import { comparisonPair } from "../model/experiment-comparison-pair";
import {
	experimentsOnKnowledgeBase,
	knowledgeBaseFilterOptions,
} from "../model/experiment-filters";
import {
	EXPERIMENT_STATUS_PILLS,
	isExperimentActive,
} from "../model/experiment-status";
import type { ExperimentSummary } from "../model/experiment-types";

const contendersOf = (
	experiment: ExperimentSummary,
	directory: StrategyDirectory,
) =>
	contendersSummary(experiment, (strategy) =>
		strategyLabelOf(directory, strategy),
	);

const ALL_KNOWLEDGE_BASES = "all-knowledge-bases";

const columnsFor = (
	knowledgeBaseName: (knowledgeBaseId: string) => string | undefined,
	directory: StrategyDirectory,
	knowledgeBaseFilter: string | undefined,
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
					search={{ knowledgeBase: knowledgeBaseFilter }}
				>
					{experiment.name}
				</DataTableRowLink>
			</span>
		),
	},
	{
		id: "knowledge-base",
		header: "Knowledge base",
		icon: LayersIcon,
		sortValue: (experiment) =>
			experiment.knowledge_base_id
				? (knowledgeBaseName(experiment.knowledge_base_id) ??
					experiment.knowledge_base_id)
				: null,
		cell: (experiment) =>
			experiment.knowledge_base_id ? (
				(knowledgeBaseName(experiment.knowledge_base_id) ??
				experiment.knowledge_base_id)
			) : (
				<span className="data-table-muted">Not recorded</span>
			),
	},
	{
		id: "testset",
		header: "Test set",
		icon: DatabaseIcon,
		sortValue: (experiment) => experiment.testset_name ?? experiment.testset_id,
		cell: (experiment) => experiment.testset_name ?? experiment.testset_id,
	},
	{
		id: "contenders",
		header: "Contenders",
		icon: UsersIcon,
		sortValue: (experiment) => contendersOf(experiment, directory),
		cell: (experiment) => (
			<span
				className="data-table-muted"
				title={contendersOf(experiment, directory)}
			>
				{contendersOf(experiment, directory)}
			</span>
		),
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

interface ExperimentListProps {
	knowledgeBaseId: string | undefined;
	onKnowledgeBaseChange: (knowledgeBaseId: string | undefined) => void;
}

/**
 * The saved experiments: the official data table, filtered by the knowledge base they ran on,
 * where two selected experiments open their comparison.
 */
export function ExperimentList({
	knowledgeBaseId,
	onKnowledgeBaseChange,
}: ExperimentListProps) {
	const experimentsQuery = useExperiments();
	const knowledgeBases = useKnowledgeBases();
	const directory = useStrategyDirectory();
	const navigate = useNavigate();
	const deleteExperiments = useDeleteExperiments();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const knowledgeBaseName = (id: string) => {
		const knowledgeBase = knowledgeBases.data?.find((item) => item.id === id);
		return knowledgeBase && displayNameOf(knowledgeBase);
	};
	const allExperiments = experimentsQuery.data;
	const options = knowledgeBaseFilterOptions(
		allExperiments ?? [],
		knowledgeBaseName,
	);
	const isFilterKnown = options.some(
		(option) => option.knowledgeBaseId === knowledgeBaseId,
	);
	const activeKnowledgeBaseId = isFilterKnown ? knowledgeBaseId : undefined;
	const experiments =
		allExperiments &&
		experimentsOnKnowledgeBase(allExperiments, activeKnowledgeBaseId);
	const countLabel = (count: number) =>
		`${formatInt(count)} ${count === 1 ? "experiment" : "experiments"}`;
	const remove = async (experimentIds: string[]) => {
		setFailureMessage(null);
		try {
			const result = await deleteExperiments.mutateAsync(experimentIds);
			setFailureMessage(
				batchFailureMessage(
					result,
					(experimentId) =>
						allExperiments?.find(
							(experiment) => experiment.experiment_id === experimentId,
						)?.name ?? experimentId,
				),
			);
		} catch (error) {
			setFailureMessage(
				messageOf(error, "The experiments could not be deleted."),
			);
		}
	};
	return (
		<>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<DataTable
				label="Saved experiments"
				columns={columnsFor(
					knowledgeBaseName,
					directory,
					activeKnowledgeBaseId,
				)}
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
					<span className="table-filters">
						<Select
							value={activeKnowledgeBaseId ?? ALL_KNOWLEDGE_BASES}
							onValueChange={(value) =>
								onKnowledgeBaseChange(
									value === ALL_KNOWLEDGE_BASES ? undefined : value,
								)
							}
							disabled={options.length === 0}
						>
							<SelectTrigger
								className="table-filter-trigger"
								aria-label="Knowledge base"
							>
								<LayersIcon size={14} aria-hidden="true" />
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={ALL_KNOWLEDGE_BASES}>
									All knowledge bases
								</SelectItem>
								{options.map((option) => (
									<SelectItem
										key={option.knowledgeBaseId}
										value={option.knowledgeBaseId}
									>
										{option.label} ({formatInt(option.experimentCount)})
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<span>
							Select two experiments to compare them, or any to delete.
						</span>
					</span>
				}
				summary={
					experiments &&
					allExperiments &&
					(activeKnowledgeBaseId
						? `${formatInt(experiments.length)} of ${countLabel(allExperiments.length)}`
						: countLabel(experiments.length))
				}
				empty={
					<EmptyState
						icon={FlaskIcon}
						title="No experiments yet"
						action={
							<Button asChild variant="secondary">
								<Link to="/experiments/new">
									<PlusIcon size={14} aria-hidden="true" />
									New experiment
								</Link>
							</Button>
						}
					>
						An experiment runs several configurations on one test set and
						compares their answers.
					</EmptyState>
				}
				selection={{
					actions: (selected, clear) => {
						const pair = comparisonPair(selected);
						return (
							<>
								<ConfirmButton
									variant="quiet"
									tone="danger"
									labelIcon={TrashIcon}
									label={`Delete ${formatInt(selected.length)}`}
									confirmLabel={`Delete ${formatInt(selected.length)} for good`}
									disabled={selected.some((experiment) =>
										isExperimentActive(experiment.status),
									)}
									title={
										selected.some((experiment) =>
											isExperimentActive(experiment.status),
										)
											? "A running experiment can not be deleted"
											: undefined
									}
									onConfirm={async () => {
										await remove(
											selected.map((experiment) => experiment.experiment_id),
										);
										clear();
									}}
								/>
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
											search: { compare: pair.baselineExperimentId },
										})
									}
								>
									<GitCompareIcon size={14} aria-hidden="true" />
									Compare
								</Button>
							</>
						);
					},
				}}
			/>
		</>
	);
}
