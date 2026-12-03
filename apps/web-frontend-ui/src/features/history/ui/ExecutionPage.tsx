import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArchiveX, Database, History, ListChecks } from "lucide-react";

import { CaseVerdictTable, ScorecardTable } from "@/features/experiments";
import {
	indexDescriptionsFor,
	useIndexCatalog,
} from "@/features/knowledge-bases";
import {
	ProvenanceList,
	useSettledEmbeddingSelection,
} from "@/features/providers";
import { isRetryable, messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { PageHeader } from "@/shared/ui/PageHeader";
import { StatusPill } from "@/shared/ui/StatusPill";
import { executionQueryOptions } from "../api/history-queries";
import { isUnreadableRunError, runVerdict } from "../model/executions";
import type { EvaluationJob, ExecutionRecord } from "../model/history-types";
import { storedRunOf } from "../model/stored-runs";
import { RunPanel } from "./RunPanel";

function EvaluationDetail({
	record,
	job,
}: {
	record: ExecutionRecord;
	job: EvaluationJob;
}) {
	const judgeNote = job.correctness_judge_configured
		? "Correctness comes from Jev comparing each answer with its expected answer."
		: "Correctness is empty because no correctness judge was configured.";
	return (
		<>
			<section className="block" aria-labelledby="scorecards-title">
				<div className="block-head">
					<h2 className="block-title" id="scorecards-title">
						<Database className="title-icon" aria-hidden="true" />
						Dataset {job.dataset_id}, {formatInt(job.cases.length)} questions
					</h2>
					<p className="hint">
						{formatDateTime(record.summary.created_at)}. {judgeNote} Hover a
						value for its 95% confidence interval.
					</p>
					<ProvenanceList providers={job.providers_used} />
				</div>
				<ScorecardTable
					scorecards={job.scorecards ?? []}
					baselineStrategy={job.baseline_strategy}
				/>
			</section>
			<section className="block" aria-labelledby="cases-title">
				<div className="block-head">
					<h3 className="block-title" id="cases-title">
						<ListChecks className="title-icon" aria-hidden="true" />
						Every question
					</h3>
				</div>
				<CaseVerdictTable
					strategies={job.strategies}
					indexIds={job.index_ids}
					rows={job.cases}
				/>
			</section>
		</>
	);
}

function StoredRun({ record }: { record: ExecutionRecord }) {
	const embedding = useSettledEmbeddingSelection();
	const { catalog } = useIndexCatalog(
		record.summary.knowledge_base_ids,
		embedding,
	);
	const run = storedRunOf(
		record,
		indexDescriptionsFor(catalog, record.summary.knowledge_base_ids),
	);
	if (!run) return <Alert>This saved run has no results to show.</Alert>;
	return (
		<section className="results" aria-label="Saved results">
			<RunPanel run={run} />
		</section>
	);
}

function BackToRuns() {
	return (
		<Button asChild variant="quiet">
			<Link to="/history">Back to runs</Link>
		</Button>
	);
}

function UnreadableRun({ executionId }: { executionId: string }) {
	return (
		<>
			<PageHeader
				icon={ArchiveX}
				eyebrow="Runs"
				title="This run uses an old save format"
				titleId="run-title"
				description="An earlier version of Ragson saved this run in a format that this version cannot read, so its answers and scores cannot be shown."
				actions={<BackToRuns />}
			/>
			<Collapsible className="history-unreadable">
				<CollapsibleTrigger>Details</CollapsibleTrigger>
				<CollapsibleContent>
					<p className="hint">
						Run id <code>{executionId}</code>
					</p>
				</CollapsibleContent>
			</Collapsible>
		</>
	);
}

function RunPageHeader({ record }: { record: ExecutionRecord }) {
	const verdict = runVerdict(record.summary);
	return (
		<PageHeader
			icon={History}
			eyebrow={`Runs / ${formatDateTime(record.summary.created_at)}`}
			title={record.summary.question}
			titleId="run-title"
			actions={
				<>
					{verdict && (
						<StatusPill
							status={verdict.allFailed ? "failed" : "done"}
							label={verdict.label}
						/>
					)}
					<BackToRuns />
				</>
			}
		/>
	);
}

export function ExecutionPage({ executionId }: { executionId: string }) {
	const execution = useQuery(executionQueryOptions(executionId));
	if (execution.isError && isUnreadableRunError(execution.error))
		return (
			<div className="workspace-section">
				<UnreadableRun executionId={executionId} />
			</div>
		);
	return (
		<div className="workspace-section">
			{execution.data ? (
				<RunPageHeader record={execution.data} />
			) : (
				<PageHeader
					icon={History}
					eyebrow="Runs"
					title="Saved run"
					titleId="run-title"
					actions={<BackToRuns />}
				/>
			)}
			<div className="history-detail" aria-busy={execution.isPending}>
				{execution.isPending && <span className="skeleton skeleton-node" />}
				{execution.isError && (
					<Alert>
						<span>
							{messageOf(execution.error, "Could not open this run.")}
						</span>
						{isRetryable(execution.error) && (
							<Button
								type="button"
								variant="quiet"
								onClick={() => void execution.refetch()}
							>
								Try again
							</Button>
						)}
					</Alert>
				)}
				{execution.data?.evaluation ? (
					<EvaluationDetail
						record={execution.data}
						job={execution.data.evaluation}
					/>
				) : (
					execution.data && <StoredRun record={execution.data} />
				)}
			</div>
		</div>
	);
}
