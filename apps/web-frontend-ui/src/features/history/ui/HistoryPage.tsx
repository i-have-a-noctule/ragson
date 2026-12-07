import { Link } from "@tanstack/react-router";
import {
	ArrowRight,
	CircleAlert,
	Clock,
	History,
	Layers,
	ListChecks,
	MessageSquare,
	RefreshCw,
	SlidersHorizontal,
} from "lucide-react";
import { displayNameOf, useKnowledgeBases } from "@/features/knowledge-bases";
import { strategyInfo } from "@/features/strategies";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt, formatPercent } from "@/shared/lib/format";
import { placeholderKeys } from "@/shared/lib/placeholder-keys";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	DataTable,
	type DataTableColumn,
	DataTableRowLink,
} from "@/shared/ui/DataTable";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Meter, Panel, PanelGrid } from "@/shared/ui/Panel";
import { StatTile } from "@/shared/ui/StatTile";
import { useExecutions } from "../api/history-queries";
import { countLabel, questionRuns, runVerdict } from "../model/executions";
import type { ExecutionSummary } from "../model/history-types";
import { runTotals, strategyUsage } from "../model/run-totals";

const TILE_COUNT = 4;

function RunStatTiles({ summaries }: { summaries: ExecutionSummary[] }) {
	const totals = runTotals(summaries);
	return (
		<>
			<StatTile
				icon={History}
				label="Showing newest"
				value={formatInt(totals.runs)}
				note="Newest saved question runs"
			/>
			<StatTile
				icon={MessageSquare}
				label="Answers"
				value={formatInt(totals.answers)}
				note="One per architecture and question"
			/>
			<StatTile
				icon={ListChecks}
				label="Passed checks"
				value={
					totals.scored === 0
						? "None scored"
						: formatPercent(totals.passed / totals.scored)
				}
				note={`${formatInt(totals.passed)} of ${formatInt(totals.scored)} scored answers`}
				tone={totals.passed > 0 ? "brand" : undefined}
			/>
			<StatTile
				icon={CircleAlert}
				label="Failed"
				value={formatInt(totals.failed)}
				tone={totals.failed > 0 ? "alert" : undefined}
			/>
		</>
	);
}

function RunRatio({ summary }: { summary: ExecutionSummary }) {
	const verdict = runVerdict(summary);
	if (!verdict) return <span className="data-table-muted">Not scored</span>;
	return (
		<span className="data-table-meter">
			<Meter
				fraction={summary.passed_count / summary.scored_count}
				label="Passed checks"
			/>
			<span
				className="history-run-ratio"
				data-tone={verdict.allFailed ? "alert" : undefined}
			>
				{verdict.label}
			</span>
		</span>
	);
}

const architecturesLabelOf = (summary: ExecutionSummary) =>
	summary.strategies.length === 1
		? strategyInfo(summary.strategies[0]).label
		: countLabel(summary.strategies.length, "architecture");

function RunsTable({ summaries }: { summaries: ExecutionSummary[] }) {
	const knowledgeBases = useKnowledgeBases();
	const knowledgeBaseNamesOf = (summary: ExecutionSummary) =>
		summary.knowledge_base_ids
			.map((knowledgeBaseId) => {
				const knowledgeBase = knowledgeBases.data?.find(
					(candidate) => candidate.id === knowledgeBaseId,
				);
				return knowledgeBase ? displayNameOf(knowledgeBase) : knowledgeBaseId;
			})
			.join(", ");
	const columns: DataTableColumn<ExecutionSummary>[] = [
		{
			id: "question",
			header: "Question",
			icon: MessageSquare,
			sortValue: (summary) => summary.question,
			cell: (summary) => (
				<span className="data-table-name">
					<DataTableRowLink
						to="/history/$executionId"
						params={{ executionId: summary.execution_id }}
					>
						{summary.question}
					</DataTableRowLink>
				</span>
			),
		},
		{
			id: "knowledge-base",
			header: "Knowledge base",
			icon: Layers,
			sortValue: knowledgeBaseNamesOf,
			cell: (summary) => (
				<span className="data-table-muted">
					{knowledgeBaseNamesOf(summary)}
				</span>
			),
		},
		{
			id: "architectures",
			header: "Architectures",
			icon: SlidersHorizontal,
			sortValue: architecturesLabelOf,
			cell: (summary) => (
				<span className="data-table-muted">
					{architecturesLabelOf(summary)}
				</span>
			),
		},
		{
			id: "passed",
			header: "Passed checks",
			icon: ListChecks,
			align: "end",
			sortValue: (summary) =>
				summary.scored_count > 0
					? summary.passed_count / summary.scored_count
					: null,
			cell: (summary) => <RunRatio summary={summary} />,
		},
		{
			id: "asked",
			header: "Asked",
			icon: Clock,
			align: "end",
			sortValue: (summary) => summary.created_at,
			cell: (summary) => (
				<span className="data-table-muted">
					{formatDateTime(summary.created_at)}
				</span>
			),
		},
	];
	return (
		<DataTable
			label="Question runs"
			columns={columns}
			rows={summaries}
			rowKey={(summary) => summary.execution_id}
			rowLabel={(summary) => summary.question}
			status="success"
			initialSort={{ columnId: "asked", direction: "descending" }}
			summary={`${formatInt(summaries.length)} ${summaries.length === 1 ? "run" : "runs"}`}
			toolbar={<span>Open a run to read its answers and scores again.</span>}
			empty={
				<EmptyState icon={History} title="No question runs yet">
					Runs show here after a question is asked on an architecture.
				</EmptyState>
			}
		/>
	);
}

function ArchitectureUsagePanel({
	summaries,
}: {
	summaries: ExecutionSummary[];
}) {
	const usage = strategyUsage(summaries);
	return (
		<Panel
			icon={SlidersHorizontal}
			title="Architectures in recent runs"
			titleId="history-architectures-title"
		>
			{usage.length === 0 ? (
				<p className="hint">No architecture has run yet.</p>
			) : (
				<div className="history-usage-list">
					{usage.map(({ strategy, runCount }) => (
						<div key={strategy} className="mc-bar-row">
							<span>{strategyInfo(strategy).label}</span>
							<Meter
								fraction={runCount / summaries.length}
								label={`Runs with ${strategyInfo(strategy).label}`}
							/>
							<span>{countLabel(runCount, "run")}</span>
						</div>
					))}
				</div>
			)}
		</Panel>
	);
}

function RunPanels() {
	const executions = useExecutions();
	if (executions.isError)
		return (
			<Panel icon={History} title="Recent runs" titleId="history-recent-title">
				<Alert>
					<span>{messageOf(executions.error, "Could not load runs.")}</span>
					{isRetryable(executions.error) && (
						<Button
							type="button"
							variant="quiet"
							onClick={() => void executions.refetch()}
						>
							Try again
						</Button>
					)}
				</Alert>
			</Panel>
		);
	if (!executions.data)
		return placeholderKeys(TILE_COUNT).map((key) => (
			<span key={key} className="skeleton stat-tile-skeleton" />
		));
	const runs = questionRuns(executions.data);
	return (
		<>
			<RunStatTiles summaries={runs} />
			<RunsTable summaries={runs} />
			<ArchitectureUsagePanel summaries={runs} />
		</>
	);
}

export function HistoryPage() {
	const executions = useExecutions();
	return (
		<div className="workspace-section">
			<PageHeader
				icon={History}
				title="Runs"
				titleId="history-title"
				description={
					<>
						Every question run on this platform, newest first, saved in the
						active app database. Open one to read its answers and scores again.{" "}
						<Link to="/experiments">
							Experiments are on the Experiments screen
							<ArrowRight size={12} aria-hidden="true" />
						</Link>
						.
					</>
				}
				actions={
					<Button
						type="button"
						variant="quiet"
						onClick={() => void executions.refetch()}
					>
						<RefreshCw size={14} aria-hidden="true" />
						Refresh
					</Button>
				}
			/>
			<PanelGrid>
				<RunPanels />
			</PanelGrid>
		</div>
	);
}
