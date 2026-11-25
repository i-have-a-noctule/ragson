import {
	CircleAlert,
	FileText,
	Gavel,
	History,
	ListChecks,
	Users,
} from "lucide-react";
import { strategyInfo } from "@/features/strategies";
import { formatInt } from "@/shared/lib/format";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	type EvaluationFinding,
	evaluationFindings,
	evaluationOf,
	formatPrecisePercent,
	formatSimilarity,
	GATE_STATUS_LABELS,
	gateStatusOf,
	metricOf,
} from "../model/answer-evaluation";
import {
	collectPassageUsage,
	compareByUsageThenRank,
	resultsByIndex,
	runsOnIndex,
} from "../model/run-metrics";
import type {
	AnswerEvaluation,
	GateName,
	PassageUsage,
	RAGResult,
	ReferenceFreeMetric,
	RunView,
	StrategyRun,
} from "../model/run-types";
import { isJobEnded } from "../model/stored-runs";
import {
	comparesIndexes,
	finishedResults,
	runKeyFor,
	runKeyOf,
	runsOfView,
	runTitle,
} from "../model/strategy-runs";
import { IndexChip } from "./IndexChip";

const EVALUATION_SKELETON_WIDTH_PX = 72;

const NOT_MEASURED_REASONS: Partial<Record<ReferenceFreeMetric, string>> = {
	sentence_support:
		"Not measured: the answer and the passages are in different languages, or the answer is too short.",
	cross_strategy_agreement:
		"Not measured: needs at least three runs, and figures in the answers to compare.",
	hallucinated_character_fraction: "Not measured: the detector could not run.",
	question_context_similarity:
		"Not measured: the passages could not be embedded.",
};

const GLOSSARY: { term: string; description: string }[] = [
	{
		term: "Verdict",
		description:
			"An answer passes when none of the three checks fails. No expected answer is needed.",
	},
	{
		term: "Invented figures",
		description:
			"Numbers, dates, versions, codes or names in the answer that appear neither in the retrieved passages nor in the question.",
	},
	{
		term: "Detector",
		description:
			"Share of the answer that the LettuceDetect model marks as unsupported by the passages. Fails above the configured maximum.",
	},
	{
		term: "Question match",
		description:
			"Highest similarity between the question and a retrieved passage, using the run embedding model. A confident answer with low similarity fails.",
	},
	{
		term: "Sentence support",
		description:
			"Average share of each sentence content words that also appear in the passages.",
	},
	{
		term: "Agreement",
		description:
			"How much the figures in this answer overlap with the figures in the other answers.",
	},
	{
		term: "Outside citations",
		description: "Documents the answer cites that the run never retrieved.",
	},
	{
		term: "Over-refusal",
		description:
			"The answer declined although the passages closely match the question.",
	},
];

const CHECK_COLUMNS = [
	"Invented figures",
	"Detector",
	"Question match",
	"Sentence support",
	"Agreement",
	"Outside citations",
	"Over-refusal",
];

function NotMeasuredCell({ metric }: { metric: ReferenceFreeMetric }) {
	const reason = NOT_MEASURED_REASONS[metric] ?? "Not measured.";
	return (
		<TableCell>
			<span className="muted" title={reason}>
				n/a
			</span>
			<span className="sr-only"> ({reason})</span>
		</TableCell>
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
		<TableCell>
			<span className="metric-value">{format(measurement)}</span>
		</TableCell>
	);
}

function GateCell({
	evaluation,
	gate,
	measurement,
}: {
	evaluation: AnswerEvaluation;
	gate: GateName;
	measurement: string;
}) {
	const status = gateStatusOf(evaluation, gate);
	return (
		<TableCell>
			<span className="check-result" data-status={status}>
				<span className="sr-only">{GATE_STATUS_LABELS[status]}: </span>
				{measurement}
			</span>
		</TableCell>
	);
}

function VerdictPill({
	run,
	jobEnded,
}: {
	run: StrategyRun;
	jobEnded: boolean;
}) {
	if (run.status === "failed")
		return (
			<StatusPill status="failed" label="Run failed" showsMarker={false} />
		);
	const isAwaitingAnswer = run.status === "pending" || run.status === "running";
	if (isAwaitingAnswer)
		return <StatusPill status="pending" label="Waiting for answer" />;
	const evaluation = evaluationOf(run);
	if (evaluation === null) {
		return jobEnded ? (
			<StatusPill status="pending" label="Not scored" />
		) : (
			<StatusPill status="running" label="Scoring" />
		);
	}
	return evaluation.passed ? (
		<StatusPill status="done" label="Passed" />
	) : (
		<StatusPill status="failed" label="Failed" />
	);
}

function EvaluationCells({ evaluation }: { evaluation: AnswerEvaluation }) {
	const figureCount = metricOf(evaluation, "unsupported_figure_count") ?? 0;
	const flaggedFraction = metricOf(
		evaluation,
		"hallucinated_character_fraction",
	);
	const similarity = metricOf(evaluation, "question_context_similarity");
	const overRefusal = metricOf(evaluation, "over_refusal");
	return (
		<>
			<GateCell
				evaluation={evaluation}
				gate="unsupported_figures"
				measurement={figureCount ? formatInt(figureCount) : "none"}
			/>
			<GateCell
				evaluation={evaluation}
				gate="hallucination_detector"
				measurement={
					flaggedFraction === null
						? "n/a"
						: `${formatPrecisePercent(flaggedFraction)} flagged`
				}
			/>
			<GateCell
				evaluation={evaluation}
				gate="retrieval_answer_mismatch"
				measurement={similarity === null ? "n/a" : formatSimilarity(similarity)}
			/>
			<MeasuredCell
				evaluation={evaluation}
				metric="sentence_support"
				format={formatPrecisePercent}
			/>
			<MeasuredCell
				evaluation={evaluation}
				metric="cross_strategy_agreement"
				format={formatPrecisePercent}
			/>
			<MeasuredCell
				evaluation={evaluation}
				metric="citations_outside_context_count"
				format={formatInt}
			/>
			{overRefusal === null ? (
				<NotMeasuredCell metric="over_refusal" />
			) : (
				<TableCell>{overRefusal ? "Yes" : "No"}</TableCell>
			)}
		</>
	);
}

function WaitingCells() {
	return CHECK_COLUMNS.map((column) => (
		<TableCell key={column}>
			<span
				className="skeleton"
				style={{ width: EVALUATION_SKELETON_WIDTH_PX }}
			/>
			<span className="sr-only">Waiting</span>
		</TableCell>
	));
}

function CheckRow({
	view,
	run,
	jobEnded,
}: {
	view: RunView;
	run: StrategyRun;
	jobEnded: boolean;
}) {
	const evaluation = evaluationOf(run);
	return (
		<TableRow>
			<TableHead scope="row" className="sticky-col">
				<span className="strategy-cell">
					{strategyInfo(run.strategy).label}
					{comparesIndexes(view) && (
						<span className="index-chip">{run.index_id}</span>
					)}
					{run.evaluation_error && (
						<span className="row-error">{run.evaluation_error}</span>
					)}
				</span>
			</TableHead>
			<TableCell>
				<VerdictPill run={run} jobEnded={jobEnded} />
			</TableCell>
			{evaluation ? (
				<EvaluationCells evaluation={evaluation} />
			) : (
				<WaitingCells />
			)}
		</TableRow>
	);
}

function AnswerChecks({ view }: { view: RunView }) {
	const jobEnded = isJobEnded(view.snapshot ?? undefined);
	return (
		<section className="block" aria-labelledby="checks-title">
			<div className="block-head">
				<h3 className="block-title" id="checks-title">
					<ListChecks className="title-icon" aria-hidden="true" />
					Answer checks
				</h3>
				<p className="hint">
					Each answer is checked against the passages its run retrieved, so no
					expected answer is needed. Checks run once every run has finished.
				</p>
			</div>
			<Table containerClassName="table-scroll-capped">
				<caption className="sr-only">
					Hallucination checks and grounding measurements per run
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col" className="sticky-col" icon={History}>
							Run
						</TableHead>
						<TableHead scope="col" icon={Gavel}>
							Verdict
						</TableHead>
						{CHECK_COLUMNS.map((column) => (
							<TableHead key={column} scope="col">
								{column}
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{runsOfView(view).map((run) => (
						<CheckRow
							key={runKeyOf(run)}
							view={view}
							run={run}
							jobEnded={jobEnded}
						/>
					))}
				</TableBody>
			</Table>
			<Collapsible className="latency-glossary">
				<CollapsibleTrigger>What each check measures</CollapsibleTrigger>
				<CollapsibleContent>
					<dl className="latency-glossary-list">
						{GLOSSARY.map((entry) => (
							<div key={entry.term} className="latency-glossary-item">
								<dt>{entry.term}</dt>
								<dd>{entry.description}</dd>
							</div>
						))}
					</dl>
				</CollapsibleContent>
			</Collapsible>
		</section>
	);
}

function FindingLine({ finding }: { finding: EvaluationFinding }) {
	switch (finding.kind) {
		case "figures":
			return (
				<>
					Not found in the passages or the question:{" "}
					{finding.figures.map((figure) => (
						<span key={figure} className="tag tag-warn tag-mono">
							{figure}
						</span>
					))}
				</>
			);
		case "spans":
			return (
				<>
					Detector flagged:{" "}
					{finding.spans.map((span) => (
						<mark
							key={`${span.start}-${span.end}`}
							className="flagged-span"
							title={`Detector confidence ${formatPrecisePercent(span.confidence)}`}
						>
							{span.text.trim()}
						</mark>
					))}
				</>
			);
		case "text":
			return finding.text;
	}
}

function Findings({ view }: { view: RunView }) {
	const scoredRuns = runsOfView(view).flatMap((run) => {
		const evaluation = evaluationOf(run);
		return evaluation ? [{ run, evaluation }] : [];
	});
	if (scoredRuns.length === 0) return null;
	const runFindings = scoredRuns
		.map(({ run, evaluation }) => ({
			run,
			findings: evaluationFindings(run, evaluation),
		}))
		.filter((scoredRun) => scoredRun.findings.length > 0);
	return (
		<section className="block" aria-labelledby="findings-title">
			<div className="block-head">
				<h3 className="block-title" id="findings-title">
					<CircleAlert className="title-icon" aria-hidden="true" />
					What the checks found
				</h3>
				<p className="hint">
					Hover a flagged passage of text to see how confident the detector was.
				</p>
			</div>
			{runFindings.length ? (
				<ul className="evaluation-findings">
					{runFindings.map(({ run, findings }) => (
						<li key={runKeyOf(run)} className="evaluation-finding">
							<span className="evaluation-finding-title">
								{runTitle(view, run.strategy, run.index_id)}
							</span>
							<ul className="evaluation-finding-lines">
								{findings.map((finding) => (
									<li key={finding.key}>
										<FindingLine finding={finding} />
									</li>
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

function OverlapHeaders({
	view,
	orderedResults,
}: {
	view: RunView;
	orderedResults: RAGResult[];
}) {
	const strategyHeaders = orderedResults.map((result) => (
		<TableHead
			key={runKeyFor(result.strategy, result.index_id)}
			scope="col"
			title={runTitle(view, result.strategy, result.index_id)}
		>
			{strategyInfo(result.strategy).shortLabel}
		</TableHead>
	));
	if (!comparesIndexes(view)) {
		return (
			<TableRow>
				<TableHead scope="col" icon={FileText}>
					Passage
				</TableHead>
				{strategyHeaders}
				<TableHead scope="col" icon={Users}>
					Used by
				</TableHead>
			</TableRow>
		);
	}
	return (
		<>
			<TableRow>
				<TableHead scope="col" rowSpan={2} icon={FileText}>
					Passage
				</TableHead>
				{view.indexIds.map((indexId) => {
					const columnCount = runsOnIndex(orderedResults, indexId);
					return columnCount ? (
						<TableHead
							key={indexId}
							scope="colgroup"
							colSpan={columnCount}
							className="stage-head"
						>
							{indexId}
						</TableHead>
					) : null;
				})}
				<TableHead scope="col" rowSpan={2} icon={Users}>
					Used by
				</TableHead>
			</TableRow>
			<TableRow>{strategyHeaders}</TableRow>
		</>
	);
}

function RankCell({
	usage,
	result,
}: {
	usage: PassageUsage;
	result: RAGResult;
}) {
	const rank = usage.ranksByRunKey.get(
		runKeyFor(result.strategy, result.index_id),
	);
	return (
		<TableCell className="rank-cell">
			{rank ? (
				<span className="ctx-rank">
					<span className="sr-only">position </span>
					{rank}
				</span>
			) : (
				<span className="sr-only">not used</span>
			)}
		</TableCell>
	);
}

function Overlap({ view }: { view: RunView }) {
	const orderedResults = resultsByIndex(view, finishedResults(view));
	const passageUsages = collectPassageUsage(orderedResults).sort(
		compareByUsageThenRank,
	);
	if (passageUsages.length === 0)
		return (
			<p className="hint">
				Passages appear here as soon as the first run finishes.
			</p>
		);
	return (
		<section className="block" aria-labelledby="overlap-title">
			<div className="block-head">
				<h3 className="block-title" id="overlap-title">
					<FileText className="title-icon" aria-hidden="true" />
					Retrieved passages
				</h3>
				<p className="hint">
					Each marked number is the passage's position in the prompt that run
					sent to the model. Passages many runs agree on are at the top.
					{comparesIndexes(view) &&
						" Passages are counted per index: each index cuts documents differently, so rows from different indexes never merge."}
				</p>
			</div>
			<Table variant="matrix" containerClassName="table-scroll-capped">
				<caption className="sr-only">
					Passages used by each run, with their position in the prompt
				</caption>
				<TableHeader>
					<OverlapHeaders view={view} orderedResults={orderedResults} />
				</TableHeader>
				<TableBody>
					{passageUsages.map((usage) => (
						<TableRow key={usage.passageKey}>
							<TableHead scope="row">
								<span className="passage-label">
									<code>{usage.conceptPath}</code>
									{usage.label && <span>{usage.label}</span>}
									<IndexChip view={view} indexId={usage.indexId} />
								</span>
							</TableHead>
							{orderedResults.map((result) => (
								<RankCell
									key={runKeyFor(result.strategy, result.index_id)}
									usage={usage}
									result={result}
								/>
							))}
							<TableCell className="used-by">
								{usage.ranksByRunKey.size} of{" "}
								{runsOnIndex(orderedResults, usage.indexId)}
							</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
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
