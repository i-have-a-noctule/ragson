import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";

import { strategyInfo } from "@/features/strategies";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { useExecutions } from "../api/history-queries";
import { describeChecks, isCompleted, KIND_LABELS } from "../model/executions";
import type { ExecutionSummary } from "../model/history-types";

function ChecksCell({ summary }: { summary: ExecutionSummary }) {
	const checks = describeChecks(summary);
	if (!checks) return <span className="muted">Not scored</span>;
	return (
		<span
			className="check-result"
			data-status={checks.allPassed ? "passed" : "failed"}
		>
			{checks.label}
		</span>
	);
}

function SummaryTable({ summaries }: { summaries: ExecutionSummary[] }) {
	return (
		<section className="block" aria-labelledby="history-list-title">
			<div className="block-head">
				<h2 className="block-title" id="history-list-title">
					Saved runs
				</h2>
				<p className="hint">
					{formatInt(summaries.length)} most recent, newest first.
				</p>
			</div>
			<div className="table-scroll">
				<table className="scoreboard history-table">
					<caption className="sr-only">
						Saved runs with their type, question, architectures and check
						results
					</caption>
					<thead>
						<tr>
							<th scope="col">When</th>
							<th scope="col">Type</th>
							<th scope="col">Question</th>
							<th scope="col">Architectures</th>
							<th scope="col">Checks</th>
							<th scope="col">
								<span className="sr-only">Open</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{summaries.map((summary) => (
							<tr key={summary.execution_id}>
								<td className="history-when">
									{formatDateTime(summary.created_at)}
								</td>
								<td>
									<span className="tag">{KIND_LABELS[summary.kind]}</span>
								</td>
								<th scope="row" className="history-question">
									{summary.question}
									{!isCompleted(summary) && (
										<span className="status-pill" data-status="failed">
											{summary.status}
										</span>
									)}
								</th>
								<td>
									<span className="history-strategies">
										{formatInt(summary.strategies.length)} ·{" "}
										{summary.strategies
											.map((strategy) => strategyInfo(strategy).shortLabel)
											.join(", ")}
									</span>
								</td>
								<td>
									<ChecksCell summary={summary} />
								</td>
								<td>
									<Link
										className="btn btn-link"
										to="/history/$executionId"
										params={{ executionId: summary.execution_id }}
										aria-label={`Open ${KIND_LABELS[summary.kind].toLowerCase()} from ${formatDateTime(summary.created_at)}`}
									>
										Open
										<ArrowUpRight
											className="link-arrow"
											size={12}
											aria-hidden="true"
										/>
									</Link>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
}

export function HistoryPage() {
	const executions = useExecutions();
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="history-title">
				<h1 className="display" id="history-title">
					History
				</h1>
				<p className="subhead">
					Every finished run, newest first, saved in the active app database.
					Open one to read its answers, pipelines and checks again, or start a
					new question. Dataset experiments live in Experiments.
				</p>
			</section>
			<div className="history-toolbar">
				<Link className="btn btn-link" to="/playground">
					Ask a new question
				</Link>
				<button
					type="button"
					className="btn btn-quiet"
					onClick={() => void executions.refetch()}
				>
					Refresh
				</button>
			</div>
			<div
				className="history-body"
				aria-busy={executions.isFetching}
				aria-live="polite"
			>
				{executions.isPending && <span className="skeleton skeleton-node" />}
				{executions.isError && (
					<Alert>
						<span>
							{messageOf(executions.error, "Could not load the saved runs.")}
						</span>
						<button
							type="button"
							className="btn btn-quiet"
							onClick={() => void executions.refetch()}
						>
							Try again
						</button>
					</Alert>
				)}
				{executions.isSuccess &&
					(executions.data.length ? (
						<SummaryTable summaries={executions.data} />
					) : (
						<div className="history-empty">
							<p>
								No saved runs yet. Ask a question in Playground; it is saved
								here as soon as every architecture finishes.
							</p>
							<Link className="btn btn-link" to="/playground">
								Ask a question
							</Link>
						</div>
					))}
			</div>
		</div>
	);
}
