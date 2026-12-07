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
import { displayNameOf, useKnowledgeBases } from "@/features/knowledge-bases";
import {
	type StrategyDirectory,
	strategyShortLabelOf,
	useStrategyDirectory,
} from "@/features/strategies";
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { useExperiments } from "../api/experiment-queries";
import { comparisonPair } from "../model/experiment-comparison-pair";
import {
	experimentsOnKnowledgeBase,
	knowledgeBaseFilterOptions,
} from "../model/experiment-filters";
import { EXPERIMENT_STATUS_PILLS } from "../model/experiment-status";
import type { ExperimentSummary } from "../model/experiment-types";

const architecturesOf = (
	experiment: ExperimentSummary,
	directory: StrategyDirectory,
) =>
	experiment.strategies
		.map((strategy) => strategyShortLabelOf(directory, strategy))
		.join(", ");

const ALL_KNOWLEDGE_BASES = "all-knowledge-bases";

const columnsFor = (
	knowledgeBaseName: (knowledgeBaseId: string) => string | undefined,
	directory: StrategyDirectory,
): DataTableColumn<ExperimentSummary>[] => [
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
		sortValue: (experiment) => architecturesOf(experiment, directory),
		cell: (experiment) => (
			<span className="data-table-muted">
				{architecturesOf(experiment, directory)}
			</span>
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
	return (
		<DataTable
			label="Saved experiments"
			columns={columnsFor(knowledgeBaseName, directory)}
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
				<span className="experiment-list-filter">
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
							className="experiment-list-filter-trigger"
							aria-label="Knowledge base"
						>
							<Layers size={14} aria-hidden="true" />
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
					<span>Select two experiments to compare their scores.</span>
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
