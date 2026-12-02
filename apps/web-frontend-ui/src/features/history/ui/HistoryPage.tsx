import { Link } from "@tanstack/react-router";
import {
	CircleAlert,
	History,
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

function RunContext({ summary }: { summary: ExecutionSummary }) {
	const knowledgeBases = useKnowledgeBases();
	const names = summary.knowledge_base_ids.map((knowledgeBaseId) => {
		const knowledgeBase = knowledgeBases.data?.find(
			(candidate) => candidate.id === knowledgeBaseId,
		);
		return knowledgeBase ? displayNameOf(knowledgeBase) : knowledgeBaseId;
	});
	const architectures =
		summary.strategies.length === 1
			? strategyInfo(summary.strategies[0]).label
			: countLabel(summary.strategies.length, "architecture");
	return (
		<span className="mc-sub">
			{[...names, architectures, formatDateTime(summary.created_at)].join(
				" · ",
			)}
		</span>
	);
}

function RunRatio({ summary }: { summary: ExecutionSummary }) {
	const verdict = runVerdict(summary);
	if (!verdict)
		return (
			<>
				<span />
				<span>Not scored</span>
			</>
		);
	return (
		<>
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
		</>
	);
}

function RecentRunsPanel({ summaries }: { summaries: ExecutionSummary[] }) {
	return (
		<Panel
			icon={History}
			title="Question runs"
			titleId="history-recent-title"
			span={7}
		>
			{summaries.length === 0 ? (
				<p className="hint">No saved question runs yet.</p>
			) : (
				<ul className="history-run-list history-run-list-capped scroll-visible">
					{summaries.map((summary) => (
						<li key={summary.execution_id} className="history-run-row">
							<div className="history-run-question">
								<Link
									className="history-run-link"
									to="/history/$executionId"
									params={{ executionId: summary.execution_id }}
								>
									{summary.question}
								</Link>
								<RunContext summary={summary} />
							</div>
							<RunRatio summary={summary} />
						</li>
					))}
				</ul>
			)}
		</Panel>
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
			span={5}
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
			<RecentRunsPanel summaries={runs} />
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
