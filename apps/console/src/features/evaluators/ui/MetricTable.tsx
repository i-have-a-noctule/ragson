import { Link } from "@tanstack/react-router";
import { formatInt } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import {
	DataTable,
	type DataTableColumn,
	DataTableRowLink,
} from "@/shared/ui/DataTable";
import type { DataTableGroupInfo } from "@/shared/ui/DataTableGroupMenu";
import { EmptyState } from "@/shared/ui/EmptyState";
import type { ConceptLoop } from "@/shared/ui/explainer/concept-loop";
import { LoopCard } from "@/shared/ui/explainer/LoopCard";
import {
	AgentIcon,
	ArrowDownIcon,
	ArrowRightIcon,
	ArrowUpIcon,
	CoinsIcon,
	CpuIcon,
	DocumentIcon,
	type IconComponent,
	InfoIcon,
	MessageSquareIcon,
	PlayIcon,
	PlusIcon,
	ScaleIcon,
	TextQuoteIcon,
} from "@/shared/ui/icons";
import { METRIC_STAGES, type MetricStage } from "../model/metric-stages";
import { METRIC_RUN_TEXTS, type Metric, SCORER_NAMES } from "../model/metrics";
import { EditPromptLink } from "./EditPromptLink";
import { MetricTags } from "./MetricTags";
import { SCORER_ICONS } from "./metric-scorer-icons";

const STAGE_ICONS: Record<MetricStage, IconComponent> = {
	answer: MessageSquareIcon,
	grounding: TextQuoteIcon,
	retrieval: DocumentIcon,
	agent: AgentIcon,
	cost: CoinsIcon,
};

const columnsFor = (
	editedJudgeIds: readonly string[],
	loopOf: (metric: Metric) => ConceptLoop,
): DataTableColumn<Metric>[] => [
	{
		id: "metric",
		header: "Metric",
		icon: ScaleIcon,
		cell: (metric) => (
			<>
				<span className="data-table-name">
					<LoopCard loop={loopOf(metric)}>
						<span>
							<DataTableRowLink
								to="/evals/$metricId"
								params={{ metricId: metric.id }}
							>
								{metric.label}
							</DataTableRowLink>
						</span>
					</LoopCard>
					<MetricTags
						metric={metric}
						isEdited={editedJudgeIds.includes(metric.id)}
					/>
				</span>
				<span className="metric-question">{metric.question}</span>
			</>
		),
	},
	{
		id: "meaning",
		header: "What a bad score means",
		icon: InfoIcon,
		cell: (metric) => {
			const isLowBad = metric.better === "higher";
			const Icon = isLowBad ? ArrowDownIcon : ArrowUpIcon;
			return (
				<span className="metric-meaning" title={metric.badMeaning}>
					<b>
						<Icon size={12} aria-hidden="true" />
						{isLowBad ? "Low:" : "High:"}
					</b>{" "}
					{metric.badMeaning}
				</span>
			);
		},
	},
	{
		id: "scorer",
		header: "How it is scored",
		icon: CpuIcon,
		cell: (metric) => {
			const Icon = SCORER_ICONS[metric.scorer];
			return (
				<span className="metric-fact">
					<span>
						<Icon size={14} aria-hidden="true" />
						{SCORER_NAMES[metric.scorer]}
					</span>
					<small>{metric.cost}</small>
				</span>
			);
		},
	},
	{
		id: "runs",
		header: "When it runs",
		icon: PlayIcon,
		cell: (metric) => {
			const { label, hint } = METRIC_RUN_TEXTS[metric.runs];
			return (
				<span className="metric-fact">
					<span>{label}</span>
					{hint && <small>{hint}</small>}
				</span>
			);
		},
	},
];

interface MetricTableProps {
	metrics: readonly Metric[];
	editedJudgeIds: readonly string[];
	isPending: boolean;
	/** The short animation of a metric, played while its name is under the pointer or holds the focus. */
	loopOf: (metric: Metric) => ConceptLoop;
}

/** Every metric in one table, in groups by pipeline step, the most relevant step first. */
export function MetricTable({
	metrics,
	editedJudgeIds,
	isPending,
	loopOf,
}: MetricTableProps) {
	return (
		<div className="metric-table">
			<DataTable
				label="Metrics"
				columns={columnsFor(editedJudgeIds, loopOf)}
				rows={[...metrics]}
				rowKey={(metric) => metric.id}
				rowLabel={(metric) => metric.label}
				groupOf={(metric) => metric.stage}
				groupInfo={stageGroupOf}
				status={isPending ? "pending" : "success"}
				summary={`${formatInt(metrics.length)} metrics`}
				toolbar={
					<span className="metric-table-hint">
						Point at a name to see how the metric works.
					</span>
				}
				rowActions={(metric) => <MetricRowAction metric={metric} />}
				actionsHeader="Action"
				empty={
					<EmptyState
						icon={ScaleIcon}
						title="No metrics yet"
						action={
							<Button asChild variant="secondary">
								<Link to="/evals/new">
									<PlusIcon size={14} aria-hidden="true" />
									New metric
								</Link>
							</Button>
						}
					>
						Write a prompt that checks every answer.
					</EmptyState>
				}
			/>
		</div>
	);
}

const stageGroupOf = (stageId: string): DataTableGroupInfo => {
	const info =
		METRIC_STAGES.find(({ stage }) => stage === stageId) ?? METRIC_STAGES[0];
	return {
		label: info.label,
		description: info.question,
		icon: STAGE_ICONS[info.stage],
	};
};

/** One action on each row: a prompt can be edited, a formula or a small model can only be explained. */
function MetricRowAction({ metric }: { metric: Metric }) {
	return (
		<Button asChild variant="text">
			{metric.measurement === null ? (
				<EditPromptLink metric={metric} />
			) : (
				<Link
					to="/evals/$metricId"
					params={{ metricId: metric.id }}
					title="Ragson measures this score, so it has no prompt to edit"
				>
					How it works
					<ArrowRightIcon size={14} aria-hidden="true" />
				</Link>
			)}
		</Button>
	);
}
