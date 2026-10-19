import { ArrowUpRight } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { ProvenanceList } from '@/components/shared/ProvenanceList';
import { getExecution, listExecutions, messageOf } from '@/lib/api';
import { formatDateTime, formatInt, formatSeconds } from '@/lib/format';
import type {
	EvaluationJob,
	ExecutionKind,
	ExecutionRecord,
	ExecutionSummary,
	ExperimentRun,
	MetricSummary,
	StrategyScorecard,
} from '@/lib/schemas';
import { strategyInfo } from '@/lib/strategies';

const PERCENT = 100;
const PERCENT_DECIMAL_PLACES = 0;
const CORRECTNESS_THRESHOLD = 0.5;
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

const formatPercent = (fraction: number) => `${(fraction * PERCENT).toFixed(PERCENT_DECIMAL_PLACES)}%`;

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

function MetricText({ metric, format }: { metric: MetricSummary | undefined; format: (fraction: number) => string }) {
	if (!metric) return <span className="muted">n/a</span>;
	const interval = `${format(metric.confidence_interval_low)} to ${format(metric.confidence_interval_high)}`;
	return (
		<span className="metric-value" title={`95% confidence interval: ${interval}`}>
			{format(metric.mean)}
		</span>
	);
}

function DifferenceText({ scorecard, baseline }: { scorecard: StrategyScorecard; baseline: string }) {
	if (scorecard.strategy === baseline) return <span className="muted">baseline</span>;
	const difference = scorecard.difference_from_baseline.correctness_probability;
	if (!difference) return <span className="muted">n/a</span>;
	const sign = difference.mean > 0 ? '+' : '';
	return (
		<span className="metric-value">
			{sign}
			{formatPercent(difference.mean)}
		</span>
	);
}

function CaseVerdict({ run }: { run: ExperimentRun | undefined }) {
	const evaluation = run?.evaluation ?? null;
	if (!evaluation) return <span className="muted">Not scored</span>;
	const correctness = evaluation.reference_metrics.correctness_probability ?? null;
	const correctnessText =
		correctness === null
			? ''
			: ` · ${correctness >= CORRECTNESS_THRESHOLD ? 'correct' : 'incorrect'} (${formatPercent(correctness)})`;
	return (
		<span className="check-result" data-status={evaluation.passed ? 'passed' : 'failed'}>
			{evaluation.passed ? 'Passed' : 'Failed'}
			{correctnessText}
		</span>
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
				<div className="table-scroll">
					<table className="scoreboard">
						<caption className="sr-only">Scorecard per architecture</caption>
						<thead>
							<tr>
								<th scope="col" className="sticky-col">
									Architecture
								</th>
								<th scope="col">Answers</th>
								<th scope="col">Passed checks</th>
								<th scope="col">Correct</th>
								<th scope="col">Source recall</th>
								<th scope="col">Latency</th>
								<th scope="col">Correct vs {strategyInfo(job.baseline_strategy).shortLabel}</th>
							</tr>
						</thead>
						<tbody>
							{job.scorecards.map((scorecard) => (
								<tr key={`${scorecard.strategy}|${scorecard.index_id}`}>
									<th scope="row" className="sticky-col">
										{strategyInfo(scorecard.strategy).label}
										<span className="index-chip">{scorecard.index_id}</span>
									</th>
									<td>{formatInt(scorecard.metrics.gate_pass_rate?.sample_count ?? 0)}</td>
									<td>
										<MetricText metric={scorecard.metrics.gate_pass_rate} format={formatPercent} />
									</td>
									<td>
										<MetricText metric={scorecard.metrics.correctness_probability} format={formatPercent} />
									</td>
									<td>
										<MetricText metric={scorecard.metrics.source_recall} format={formatPercent} />
									</td>
									<td>
										<MetricText metric={scorecard.metrics.latency_ms} format={formatSeconds} />
									</td>
									<td>
										<DifferenceText scorecard={scorecard} baseline={job.baseline_strategy} />
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</section>
			<section className="block" aria-labelledby="cases-title">
				<div className="block-head">
					<h3 className="block-title" id="cases-title">
						Every question
					</h3>
				</div>
				<div className="table-scroll">
					<table className="scoreboard">
						<caption className="sr-only">Check verdict and correctness per question and architecture</caption>
						<thead>
							<tr>
								<th scope="col" className="sticky-col">
									Question
								</th>
								{job.strategies.map((strategy) => (
									<th key={strategy} scope="col">
										{strategyInfo(strategy).shortLabel}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{job.cases.map((caseResult) => (
								<tr key={caseResult.case.case_id}>
									<th scope="row" className="sticky-col history-question">
										{caseResult.case.question}
									</th>
									{job.strategies.map((strategy) => (
										<td key={strategy}>
											<CaseVerdict run={caseResult.runs.find((run) => run.strategy === strategy)} />
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>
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
					Every finished run, newest first. Open one to read its answers, pipelines and checks again, or start a new
					question.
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
							<p>No saved runs yet. Ask a question in Experiment; it is saved here as soon as every architecture finishes.</p>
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
