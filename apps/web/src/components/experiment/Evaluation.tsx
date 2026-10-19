import type { ReactNode } from 'react';
import { StatusPill } from '@/components/shared/StatusPill';
import { formatInt } from '@/lib/format';
import { collectPassageUsage, compareByUsageThenRank, resultsByIndex, runsOnIndex } from '@/lib/run/metrics';
import { comparesIndexes, experimentRuns, finishedResults, runKeyFor, runKeyOf, runTitle } from '@/lib/run/runs';
import type { PassageUsage, RunView } from '@/lib/run/schemas';
import type {
	AnswerEvaluation,
	ExperimentRun,
	GateName,
	GateResult,
	GateStatus,
	RAGResult,
	ReferenceFreeMetric,
} from '@/lib/schemas';
import { strategyInfo } from '@/lib/strategies';
import { IndexChip } from './IndexChip';

const PERCENT = 100;
const PERCENT_DECIMAL_PLACES = 1;
const SIMILARITY_DECIMAL_PLACES = 2;
const AGENTIC_STRATEGY = 'agentic';
const EVALUATION_COLUMN_COUNT = 7;

const GATE_LABELS: Record<GateName, string> = {
	unsupported_figures: 'Invented figures',
	hallucination_detector: 'Detector',
	retrieval_answer_mismatch: 'Question match',
};

const GATE_STATUS_LABELS: Record<GateStatus, string> = {
	passed: 'Passed',
	failed: 'Failed',
	not_evaluated: 'Not checked',
};

const NOT_MEASURED_REASONS: Partial<Record<ReferenceFreeMetric, string>> = {
	sentence_support: 'Not measured: the answer and the passages are in different languages, or the answer is too short.',
	cross_strategy_agreement: 'Not measured: needs at least three runs, and figures in the answers to compare.',
	hallucinated_character_fraction: 'Not measured: the detector could not run.',
	question_context_similarity: 'Not measured: the passages could not be embedded.',
};

const GLOSSARY: { term: string; description: string }[] = [
	{ term: 'Verdict', description: 'An answer passes when none of the three checks fails. No expected answer is needed.' },
	{
		term: 'Invented figures',
		description:
			'Numbers, dates, versions, codes or names in the answer that appear neither in the retrieved passages nor in the question.',
	},
	{
		term: 'Detector',
		description:
			'Share of the answer that the LettuceDetect model marks as unsupported by the passages. Fails above the configured maximum.',
	},
	{
		term: 'Question match',
		description:
			'Highest similarity between the question and a retrieved passage, using the run embedding model. A confident answer with low similarity fails.',
	},
	{ term: 'Sentence support', description: 'Average share of each sentence content words that also appear in the passages.' },
	{ term: 'Agreement', description: 'How much the figures in this answer overlap with the figures in the other answers.' },
	{ term: 'Outside citations', description: 'Documents the answer cites that the run never retrieved.' },
	{ term: 'Over-refusal', description: 'The answer declined although the passages closely match the question.' },
];

const CHECK_COLUMNS = [
	'Invented figures',
	'Detector',
	'Question match',
	'Sentence support',
	'Agreement',
	'Outside citations',
	'Over-refusal',
];

const formatPercent = (fraction: number) => `${(fraction * PERCENT).toFixed(PERCENT_DECIMAL_PLACES)}%`;

const formatSimilarity = (similarity: number) => similarity.toFixed(SIMILARITY_DECIMAL_PLACES);

const evaluationOf = (run: ExperimentRun) => run.evaluation ?? null;

const isJobEnded = (view: RunView) => view.snapshot?.status === 'completed' || view.snapshot?.status === 'failed';

const gateOf = (evaluation: AnswerEvaluation, gate: GateName): GateResult | undefined =>
	evaluation.gates.find((gateResult) => gateResult.name === gate);

const metricOf = (evaluation: AnswerEvaluation, metric: ReferenceFreeMetric) =>
	evaluation.reference_free_metrics[metric] ?? null;

function NotMeasuredCell({ metric }: { metric: ReferenceFreeMetric }) {
	const reason = NOT_MEASURED_REASONS[metric] ?? 'Not measured.';
	return (
		<td>
			<span className="muted" title={reason}>
				n/a
			</span>
			<span className="sr-only"> ({reason})</span>
		</td>
	);
}

interface MeasuredCellProps {
	evaluation: AnswerEvaluation;
	metric: ReferenceFreeMetric;
	format: (measurement: number) => string;
}

function MeasuredCell({ evaluation, metric, format }: MeasuredCellProps) {
	const measurement = metricOf(evaluation, metric);
	if (measurement === null) return <NotMeasuredCell metric={metric} />;
	return (
		<td>
			<span className="metric-value">{format(measurement)}</span>
		</td>
	);
}

function GateCell({ evaluation, gate, measurement }: { evaluation: AnswerEvaluation; gate: GateName; measurement: string }) {
	const status = gateOf(evaluation, gate)?.status ?? 'not_evaluated';
	return (
		<td>
			<span className="check-result" data-status={status}>
				<span className="sr-only">{GATE_STATUS_LABELS[status]}: </span>
				{measurement}
			</span>
		</td>
	);
}

function VerdictPill({ run, jobEnded }: { run: ExperimentRun; jobEnded: boolean }) {
	if (run.status === 'failed') return <StatusPill status="failed" label="Run failed" showsMarker={false} />;
	const isAwaitingAnswer = run.status === 'pending' || run.status === 'running';
	if (isAwaitingAnswer) return <StatusPill status="pending" label="Waiting for answer" />;
	const evaluation = evaluationOf(run);
	if (evaluation === null) {
		return jobEnded ? <StatusPill status="pending" label="Not scored" /> : <StatusPill status="running" label="Scoring" />;
	}
	return evaluation.passed ? <StatusPill status="done" label="Passed" /> : <StatusPill status="failed" label="Failed" />;
}

function EvaluationCells({ evaluation }: { evaluation: AnswerEvaluation }) {
	const figureCount = metricOf(evaluation, 'unsupported_figure_count') ?? 0;
	const flaggedFraction = metricOf(evaluation, 'hallucinated_character_fraction');
	const similarity = metricOf(evaluation, 'question_context_similarity');
	const overRefusal = metricOf(evaluation, 'over_refusal');
	return (
		<>
			<GateCell evaluation={evaluation} gate="unsupported_figures" measurement={figureCount ? formatInt(figureCount) : 'none'} />
			<GateCell
				evaluation={evaluation}
				gate="hallucination_detector"
				measurement={flaggedFraction === null ? 'n/a' : `${formatPercent(flaggedFraction)} flagged`}
			/>
			<GateCell
				evaluation={evaluation}
				gate="retrieval_answer_mismatch"
				measurement={similarity === null ? 'n/a' : formatSimilarity(similarity)}
			/>
			<MeasuredCell evaluation={evaluation} metric="sentence_support" format={formatPercent} />
			<MeasuredCell evaluation={evaluation} metric="cross_strategy_agreement" format={formatPercent} />
			<MeasuredCell evaluation={evaluation} metric="citations_outside_context_count" format={formatInt} />
			{overRefusal === null ? <NotMeasuredCell metric="over_refusal" /> : <td>{overRefusal ? 'Yes' : 'No'}</td>}
		</>
	);
}

function WaitingCells() {
	return Array.from({ length: EVALUATION_COLUMN_COUNT }, (_, position) => (
		<td key={position}>
			<span className="skeleton" style={{ width: 72 }} />
			<span className="sr-only">Waiting</span>
		</td>
	));
}

function CheckRow({ view, run, jobEnded }: { view: RunView; run: ExperimentRun; jobEnded: boolean }) {
	const evaluation = evaluationOf(run);
	return (
		<tr>
			<th scope="row" className="sticky-col">
				<span className="strategy-cell">
					{strategyInfo(run.strategy).label}
					{comparesIndexes(view) && <span className="index-chip">{run.index_id}</span>}
					{run.evaluation_error && <span className="row-error">{run.evaluation_error}</span>}
				</span>
			</th>
			<td>
				<VerdictPill run={run} jobEnded={jobEnded} />
			</td>
			{evaluation ? <EvaluationCells evaluation={evaluation} /> : <WaitingCells />}
		</tr>
	);
}

function AnswerChecks({ view }: { view: RunView }) {
	const jobEnded = isJobEnded(view);
	return (
		<section className="block" aria-labelledby="checks-title">
			<div className="block-head">
				<h3 className="block-title" id="checks-title">
					Answer checks
				</h3>
				<p className="hint">
					Each answer is checked against the passages its run retrieved, so no expected answer is needed. Checks run
					once every run has finished.
				</p>
			</div>
			<div className="table-scroll">
				<table className="scoreboard">
					<caption className="sr-only">Hallucination checks and grounding measurements per run</caption>
					<thead>
						<tr>
							<th scope="col" className="sticky-col">
								Run
							</th>
							<th scope="col">Verdict</th>
							{CHECK_COLUMNS.map((column) => (
								<th key={column} scope="col">
									{column}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{experimentRuns(view).map((run) => (
							<CheckRow key={runKeyOf(run)} view={view} run={run} jobEnded={jobEnded} />
						))}
					</tbody>
				</table>
			</div>
			<details className="disclosure latency-glossary">
				<summary>What each check measures</summary>
				<dl className="latency-glossary-list">
					{GLOSSARY.map((entry) => (
						<div key={entry.term} className="latency-glossary-item">
							<dt>{entry.term}</dt>
							<dd>{entry.description}</dd>
						</div>
					))}
				</dl>
			</details>
		</section>
	);
}

function findingLines(run: ExperimentRun, evaluation: AnswerEvaluation): ReactNode[] {
	const lines: ReactNode[] = [];
	if (evaluation.unsupported_figures.length) {
		lines.push(
			<>
				Not found in the passages or the question:{' '}
				{evaluation.unsupported_figures.map((figure, position) => (
					<span key={position} className="tag tag-warn tag-mono">
						{figure}
					</span>
				))}
			</>,
		);
	}
	if (evaluation.flagged_spans.length) {
		lines.push(
			<>
				Detector flagged:{' '}
				{evaluation.flagged_spans.map((span) => (
					<mark key={`${span.start}-${span.end}`} className="flagged-span" title={`Detector confidence ${formatPercent(span.confidence)}`}>
						{span.text.trim()}
					</mark>
				))}
			</>,
		);
	}
	for (const gate of evaluation.gates) {
		const isReportedFailure = gate.status === 'failed' && gate.name !== 'unsupported_figures';
		if (isReportedFailure) lines.push(`${GATE_LABELS[gate.name]} failed: ${gate.detail}`);
	}
	const outsideCitations = metricOf(evaluation, 'citations_outside_context_count') ?? 0;
	if (outsideCitations) lines.push(`Cites ${formatInt(outsideCitations)} documents it never retrieved.`);
	if (metricOf(evaluation, 'over_refusal')) lines.push('Declined to answer although the passages closely match the question.');
	for (const error of evaluation.evaluation_errors) lines.push(`Check could not run: ${error}`);
	if (run.strategy === AGENTIC_STRATEGY) lines.push(agentLine(evaluation));
	return lines;
}

function agentLine(evaluation: AnswerEvaluation): string {
	const toolCalls = metricOf(evaluation, 'tool_call_count') ?? 0;
	const repeatedSearches = metricOf(evaluation, 'duplicate_search_count') ?? 0;
	const evidencePath = metricOf(evaluation, 'evidence_path_score');
	const evidenceText =
		evidencePath === null ? 'cited no documents' : `opened ${formatPercent(evidencePath)} of the documents it cited`;
	return `Agent made ${formatInt(toolCalls)} tool calls, repeated ${formatInt(repeatedSearches)} searches and ${evidenceText}.`;
}

function Findings({ view }: { view: RunView }) {
	const scoredRuns = experimentRuns(view).flatMap((run) => {
		const evaluation = evaluationOf(run);
		return evaluation ? [{ run, evaluation }] : [];
	});
	if (scoredRuns.length === 0) return null;
	const findings = scoredRuns
		.map(({ run, evaluation }) => ({ run, lines: findingLines(run, evaluation) }))
		.filter((finding) => finding.lines.length > 0);
	return (
		<section className="block" aria-labelledby="findings-title">
			<div className="block-head">
				<h3 className="block-title" id="findings-title">
					What the checks found
				</h3>
				<p className="hint">Hover a flagged passage of text to see how confident the detector was.</p>
			</div>
			{findings.length ? (
				<ul className="evaluation-findings">
					{findings.map(({ run, lines }) => (
						<li key={runKeyOf(run)} className="evaluation-finding">
							<span className="evaluation-finding-title">{runTitle(view, run.strategy, run.index_id)}</span>
							<ul className="evaluation-finding-lines">
								{lines.map((line, position) => (
									<li key={position}>{line}</li>
								))}
							</ul>
						</li>
					))}
				</ul>
			) : (
				<p className="hint">No check flagged anything in these answers.</p>
			)}
		</section>
	);
}

function OverlapHeaders({ view, orderedResults }: { view: RunView; orderedResults: RAGResult[] }) {
	const strategyHeaders = orderedResults.map((result) => (
		<th key={runKeyFor(result.strategy, result.index_id)} scope="col" title={runTitle(view, result.strategy, result.index_id)}>
			{strategyInfo(result.strategy).shortLabel}
		</th>
	));
	if (!comparesIndexes(view)) {
		return (
			<tr>
				<th scope="col">Passage</th>
				{strategyHeaders}
				<th scope="col">Used by</th>
			</tr>
		);
	}
	return (
		<>
			<tr>
				<th scope="col" rowSpan={2}>
					Passage
				</th>
				{view.indexIds.map((indexId) => {
					const columnCount = runsOnIndex(orderedResults, indexId);
					return columnCount ? (
						<th key={indexId} scope="colgroup" colSpan={columnCount} className="stage-head">
							{indexId}
						</th>
					) : null;
				})}
				<th scope="col" rowSpan={2}>
					Used by
				</th>
			</tr>
			<tr>{strategyHeaders}</tr>
		</>
	);
}

function RankCell({ usage, result }: { usage: PassageUsage; result: RAGResult }) {
	const rank = usage.ranksByRunKey.get(runKeyFor(result.strategy, result.index_id));
	return (
		<td className="rank-cell">
			{rank ? (
				<span className="ctx-rank">
					<span className="sr-only">position </span>
					{rank}
				</span>
			) : (
				<span className="sr-only">not used</span>
			)}
		</td>
	);
}

function Overlap({ view }: { view: RunView }) {
	const orderedResults = resultsByIndex(view, finishedResults(view));
	const passageUsages = collectPassageUsage(orderedResults).sort(compareByUsageThenRank);
	if (passageUsages.length === 0) return <p className="hint">Passages appear here as soon as the first run finishes.</p>;
	return (
		<section className="block" aria-labelledby="overlap-title">
			<div className="block-head">
				<h3 className="block-title" id="overlap-title">
					Retrieved passages
				</h3>
				<p className="hint">
					Each marked number is the passage's position in the prompt that run sent to the model. Passages many runs
					agree on are at the top.
					{comparesIndexes(view) &&
						' Passages are counted per index: each index cuts documents differently, so rows from different indexes never merge.'}
				</p>
			</div>
			<div className="table-scroll">
				<table className="matrix">
					<caption className="sr-only">Passages used by each run, with their position in the prompt</caption>
					<thead>
						<OverlapHeaders view={view} orderedResults={orderedResults} />
					</thead>
					<tbody>
						{passageUsages.map((usage, position) => (
							<tr key={position}>
								<th scope="row">
									<span className="passage-label">
										<code>{usage.conceptPath}</code>
										{usage.label && <span>{usage.label}</span>}
										<IndexChip view={view} indexId={usage.indexId} />
									</span>
								</th>
								{orderedResults.map((result) => (
									<RankCell key={runKeyFor(result.strategy, result.index_id)} usage={usage} result={result} />
								))}
								<td className="used-by">
									{usage.ranksByRunKey.size} of {runsOnIndex(orderedResults, usage.indexId)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
}

export function Evaluation({ view }: { view: RunView }) {
	return (
		<>
			<AnswerChecks view={view} />
			<Findings view={view} />
			<Overlap view={view} />
		</>
	);
}
