import { ArrowUpRight } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { CaseVerdictTable } from '@/components/shared/CaseVerdictTable';
import { ProvenanceList } from '@/components/shared/ProvenanceList';
import { ScorecardTable } from '@/components/shared/ScorecardTable';
import { getExecution, listExecutions, messageOf } from '@/lib/api';
import { formatDateTime, formatInt } from '@/lib/format';
import type {
	EvaluationJob,
	ExecutionKind,
	ExecutionRecord,
	ExecutionSummary,
} from '@/lib/schemas';
import { strategyInfo } from '@/lib/strategies';

const COMPLETED_STATUS = 'completed';

const KIND_LABELS: Record<ExecutionKind, string> = {
	batch: 'Comparison',
	evaluation: 'Dataset evaluation',
	single: 'Single run',
};

type HistoryView =
	| { status: 'loading' }
	| { status: 'list'; summaries: ExecutionSummary[] }
	| { status: 'evaluation'; record: ExecutionRecord; job: EvaluationJob }
	| { status: 'failed'; message: string };

interface HistorySectionProps {
	onOpenRun: (record: ExecutionRecord) => void;
	onNewQuestion: () => void;
}

function ChecksCell({ summary }: { summary: ExecutionSummary }) {
	if (summary.scored_count === 0) return <span className="muted">Not scored</span>;
	const allPassed = summary.passed_count === summary.scored_count;
	return (
		<span className="check-result" data-status={allPassed ? 'passed' : 'failed'}>
			{formatInt(summary.passed_count)} of {formatInt(summary.scored_count)} passed
		</span>
	);
}

function SummaryTable({ summaries, onOpen }: { summaries: ExecutionSummary[]; onOpen: (executionId: string) => void }) {
	return (
		<section className="block" aria-labelledby="history-list-title">
			<div className="block-head">
				<h2 className="block-title" id="history-list-title">
					Saved runs
				</h2>
				<p className="hint">{formatInt(summaries.length)} most recent, newest first.</p>
			</div>
			<div className="table-scroll">
				<table className="scoreboard history-table">
					<caption className="sr-only">Saved runs with their type, question, architectures and check results</caption>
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
								<td className="history-when">{formatDateTime(summary.created_at)}</td>
								<td>
									<span className="tag">{KIND_LABELS[summary.kind]}</span>
								</td>
								<th scope="row" className="history-question">
									{summary.question}
									{summary.status !== COMPLETED_STATUS && (
										<span className="status-pill" data-status="failed">
											{summary.status}
										</span>
									)}
								</th>
								<td>
									<span className="history-strategies">
										{formatInt(summary.strategies.length)} ·{' '}
										{summary.strategies.map((strategy) => strategyInfo(strategy).shortLabel).join(', ')}
									</span>
								</td>
								<td>
									<ChecksCell summary={summary} />
								</td>
								<td>
									<button
										type="button"
										className="btn btn-link"
										aria-label={`Open ${KIND_LABELS[summary.kind].toLowerCase()} from ${formatDateTime(summary.created_at)}`}
										onClick={() => onOpen(summary.execution_id)}
									>
										Open
										<ArrowUpRight className="link-arrow" size={12} aria-hidden="true" />
									</button>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
}

function EvaluationDetail({ record, job, onBack }: { record: ExecutionRecord; job: EvaluationJob; onBack: () => void }) {
	const judgeNote = job.correctness_judge_configured
		? 'Correctness comes from Jev comparing each answer with its expected answer.'
		: 'Correctness is empty because no correctness judge was configured.';
	return (
		<div className="history-detail">
			<button type="button" className="btn btn-quiet" onClick={onBack}>
				Back to history
			</button>
			<section className="block" aria-labelledby="scorecards-title">
				<div className="block-head">
					<h2 className="block-title" id="scorecards-title">
						Dataset {job.dataset_id}, {formatInt(job.cases.length)} questions
					</h2>
					<p className="hint">
						{formatDateTime(record.summary.created_at)}. {judgeNote} Hover a value for its 95% confidence interval.
					</p>
					<ProvenanceList providers={job.providers_used} />
				</div>
				<ScorecardTable scorecards={job.scorecards} baselineStrategy={job.baseline_strategy} />
			</section>
			<section className="block" aria-labelledby="cases-title">
				<div className="block-head">
					<h3 className="block-title" id="cases-title">
						Every question
					</h3>
				</div>
				<CaseVerdictTable strategies={job.strategies} indexIds={job.index_ids} rows={job.cases} />
			</section>
		</div>
	);
}

export function HistorySection({ onOpenRun, onNewQuestion }: HistorySectionProps) {
	const [historyView, setHistoryView] = useState<HistoryView>({ status: 'loading' });

	const refresh = useCallback(async () => {
		setHistoryView({ status: 'loading' });
		try {
			setHistoryView({ status: 'list', summaries: await listExecutions() });
		} catch (error) {
			setHistoryView({ status: 'failed', message: messageOf(error, 'Could not load the saved runs.') });
		}
	}, []);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	const openExecution = async (executionId: string) => {
		setHistoryView({ status: 'loading' });
		try {
			const record = await getExecution(executionId);
			if (record.evaluation) {
				setHistoryView({ status: 'evaluation', record, job: record.evaluation });
				return;
			}
			onOpenRun(record);
			void refresh();
		} catch (error) {
			setHistoryView({ status: 'failed', message: messageOf(error, 'Could not open this run.') });
		}
	};

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="history-title">
				<h1 className="display" id="history-title">
					History
				</h1>
				<p className="subhead">
					Every finished run, newest first, saved in the active app database. Open one to read its answers, pipelines
					and checks again, or start a new question. Dataset experiments live in Experiments.
				</p>
			</section>
			<div className="history-toolbar">
				<button type="button" className="btn btn-link" onClick={onNewQuestion}>
					Ask a new question
				</button>
				<button type="button" className="btn btn-quiet" onClick={() => void refresh()}>
					Refresh
				</button>
			</div>
			<div className="history-body" aria-busy={historyView.status === 'loading'} aria-live="polite">
				{historyView.status === 'loading' && <span className="skeleton skeleton-node" />}
				{historyView.status === 'failed' && (
					<Alert>
						<span>{historyView.message}</span>
						<button type="button" className="btn btn-quiet" onClick={() => void refresh()}>
							Try again
						</button>
					</Alert>
				)}
				{historyView.status === 'list' &&
					(historyView.summaries.length ? (
						<SummaryTable summaries={historyView.summaries} onOpen={(executionId) => void openExecution(executionId)} />
					) : (
						<div className="history-empty">
							<p>No saved runs yet. Ask a question in Playground; it is saved here as soon as every architecture finishes.</p>
							<button type="button" className="btn btn-link" onClick={onNewQuestion}>
								Ask a question
							</button>
						</div>
					))}
				{historyView.status === 'evaluation' && (
					<EvaluationDetail record={historyView.record} job={historyView.job} onBack={() => void refresh()} />
				)}
			</div>
		</div>
	);
}
