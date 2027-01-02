import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { StoredEvaluator } from "@/features/evaluators";
import {
	ESTIMATED_COST_LABEL,
	formatCost,
	formatScore,
} from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import {
	AlertIcon,
	ArrowRightIcon,
	CheckIcon,
	CircleHelpIcon,
	ClockIcon,
	CoinsIcon,
	DocumentIcon,
	FlagIcon,
	GaugeIcon,
	type IconComponent,
	ListChecksIcon,
	ListTreeIcon,
	MessageSquareIcon,
	ScaleIcon,
	TextSearchIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import { ESTIMATED_COST_NOTE } from "../model/estimated-cost";
import type { RunAuditSearch } from "../model/experiment-detail-search";
import type {
	Contender,
	EvaluationCaseResult,
	ScoringRule,
} from "../model/experiment-types";
import {
	type InspectedRun,
	inspectedRun,
	QUESTION_VERDICT_LABELS,
	type QuestionVerdict,
	type ScoreRow,
} from "../model/question-inspector";
import { formatStageTime } from "../model/stage-latency";
import { AnswerText } from "./AnswerText";
import { ContenderEnrichment } from "./ContenderEnrichment";

const VERDICT_ICONS: Record<QuestionVerdict, IconComponent> = {
	correct: CheckIcon,
	wrong: XIcon,
	not_judged: CircleHelpIcon,
	failed: AlertIcon,
	pending: ClockIcon,
};

function VerdictTag({ verdict }: { verdict: QuestionVerdict }) {
	const Icon = VERDICT_ICONS[verdict];
	return (
		<span className="tag answer-verdict" data-verdict={verdict}>
			<Icon size={12} aria-hidden="true" />
			{QUESTION_VERDICT_LABELS[verdict]}
		</span>
	);
}

function ScoreRows({ rows }: { rows: readonly ScoreRow[] }) {
	return (
		<dl className="inspector-scores">
			{rows.map((row) => (
				<div key={row.metric} title={row.reason ?? undefined}>
					<dt>{row.label}</dt>
					<dd className="mc-mono" data-error={row.error ? true : undefined}>
						{row.error ? (
							<>
								<AlertIcon size={12} aria-hidden="true" />
								{row.error}
							</>
						) : (
							(row.text ?? "n/a")
						)}
					</dd>
				</div>
			))}
		</dl>
	);
}

function DetailHeading({
	icon: Icon,
	children,
}: {
	icon: IconComponent;
	children: ReactNode;
}) {
	return (
		<h4 className="inspector-heading">
			<Icon size={14} aria-hidden="true" />
			{children}
		</h4>
	);
}

/** The evidence behind one answer: judge scores, metrics, passages and stage times. */
function RunDetails({ inspected }: { inspected: InspectedRun }) {
	return (
		<div className="question-inspector">
			{inspected.judgeRows.length > 0 && (
				<div className="inspector-part">
					<DetailHeading icon={ScaleIcon}>Judge</DetailHeading>
					<ScoreRows rows={inspected.judgeRows} />
				</div>
			)}
			{inspected.evaluatorRows.length > 0 && (
				<div className="inspector-part">
					<DetailHeading icon={ListChecksIcon}>Your metrics</DetailHeading>
					<ScoreRows rows={inspected.evaluatorRows} />
					<p className="hint">Hover a metric for the reason of its score.</p>
				</div>
			)}
			{inspected.metricRows.length > 0 && (
				<div className="inspector-part">
					<DetailHeading icon={GaugeIcon}>Metrics</DetailHeading>
					<ScoreRows rows={inspected.metricRows} />
					<p className="hint">Hover a metric for the reason of its value.</p>
				</div>
			)}
			{inspected.passages.length > 0 && (
				<div className="inspector-part">
					<DetailHeading icon={DocumentIcon}>
						{`${inspected.passages.length} passages sent to the model`}
					</DetailHeading>
					<ol className="inspector-passages scroll-visible">
						{inspected.passages.map((passage) => (
							<li key={passage.chunkId}>
								<span className="mc-mono mc-sub">
									{passage.sourcePath} · score {formatScore(passage.score)}
								</span>
								{passage.matchedText !== null && (
									<p className="inspector-matched">
										<span className="inspector-matched-label">
											<TextSearchIcon size={12} aria-hidden="true" />
											Matched chunk
										</span>
										{passage.matchedText}
									</p>
								)}
								<AnswerText text={passage.text} />
							</li>
						))}
					</ol>
				</div>
			)}
			{inspected.stageTimes.length > 0 && (
				<div className="inspector-part">
					<DetailHeading icon={ClockIcon}>Stage times</DetailHeading>
					<dl className="inspector-scores">
						{inspected.stageTimes.map((stage) => (
							<div key={stage.component}>
								<dt className="mc-mono">{stage.component}</dt>
								<dd className="mc-mono">
									{formatStageTime(stage.milliseconds)}
								</dd>
							</div>
						))}
					</dl>
				</div>
			)}
		</div>
	);
}

function ContenderAnswer({
	inspected,
	title,
	isBaseline,
	auditLink,
}: {
	inspected: InspectedRun | null;
	title: string;
	isBaseline: boolean;
	auditLink: {
		experimentId: string;
		caseId: string;
		search: RunAuditSearch;
	};
}) {
	const correctness = inspected?.judgeRows.find(
		(row) => row.metric === "correctness_probability",
	);
	return (
		<article className="compared-answer">
			<header className="compared-answer-side">
				<h3 className="compared-answer-title">{title}</h3>
				{(inspected || isBaseline) && (
					<div className="compared-answer-verdict">
						{inspected && <VerdictTag verdict={inspected.verdict} />}
						{correctness?.text && (
							<span className="mc-mono compared-answer-score">
								{correctness.text}
							</span>
						)}
						{isBaseline && (
							<span className="tag">
								<FlagIcon size={12} aria-hidden="true" />
								Baseline
							</span>
						)}
					</div>
				)}
				{inspected && inspected.latencyMs !== null && (
					<ul className="compared-answer-meta">
						<li>
							<ClockIcon size={12} aria-hidden="true" />
							{formatStageTime(inspected.latencyMs)}
						</li>
						<li
							title={
								inspected.isCostEstimated ? ESTIMATED_COST_NOTE : undefined
							}
						>
							<CoinsIcon size={12} aria-hidden="true" />
							{formatCost(inspected.costUsd, inspected.isCostEstimated)}
							{inspected.isCostEstimated && ` ${ESTIMATED_COST_LABEL}`}
						</li>
						<li>
							<DocumentIcon size={12} aria-hidden="true" />
							{inspected.passages.length} passages
						</li>
					</ul>
				)}
				{inspected && (
					<Button asChild variant="text">
						<Link
							to="/experiments/$experimentId/cases/$caseId"
							params={{
								experimentId: auditLink.experimentId,
								caseId: auditLink.caseId,
							}}
							search={auditLink.search}
						>
							<ListTreeIcon size={14} aria-hidden="true" />
							Audit this answer
							<ArrowRightIcon size={14} aria-hidden="true" />
						</Link>
					</Button>
				)}
			</header>
			<div className="compared-answer-body">
				{!inspected ? (
					<p className="hint">This contender has no run for this question.</p>
				) : (
					<>
						{inspected.answer === null ? (
							<p className="hint">
								No answer: {inspected.runError ?? "the run did not finish"}
							</p>
						) : (
							<AnswerText text={inspected.answer} />
						)}
						{inspected.enrichment && (
							<ContenderEnrichment enrichment={inspected.enrichment} />
						)}
						{(inspected.judgeRows.length > 0 ||
							inspected.metricRows.length > 0 ||
							inspected.passages.length > 0) && (
							<Collapsible>
								<CollapsibleTrigger>
									Judge, metrics, passages and stage times
								</CollapsibleTrigger>
								<CollapsibleContent>
									<RunDetails inspected={inspected} />
								</CollapsibleContent>
							</Collapsible>
						)}
					</>
				)}
			</div>
		</article>
	);
}

interface CompareAnswersDrawerProps {
	experimentId: string;
	auditSearch: RunAuditSearch;
	caseResult: EvaluationCaseResult | null;
	contenders: readonly Contender[];
	baselineContenderId: string | null;
	names: ReadonlyMap<string, string>;
	rule: ScoringRule;
	evaluators: readonly StoredEvaluator[];
	onClose: () => void;
}

/** Level 3: one question, then its expected answer and the answer of every contender, one full-width row each. */
export function CompareAnswersDrawer({
	experimentId,
	auditSearch,
	caseResult,
	contenders,
	baselineContenderId,
	names,
	rule,
	evaluators,
	onClose,
}: CompareAnswersDrawerProps) {
	const evaluationCase = caseResult?.case;
	const expectedSourcePaths = evaluationCase?.expected_source_paths ?? [];
	return (
		<SideDrawer
			isOpen={caseResult !== null}
			isWide
			title="Compare answers"
			description="The question and its expected answer, then the answer of each contender"
			onClose={onClose}
		>
			{caseResult && evaluationCase && (
				<>
					<section
						className="compare-reference"
						aria-label="Question and expected answer"
					>
						<div className="compare-reference-part">
							<p className="compare-reference-label">
								<MessageSquareIcon size={14} aria-hidden="true" />
								Question
							</p>
							<p className="compare-reference-question">
								{evaluationCase.question}
							</p>
						</div>
						<div className="compare-reference-part">
							<p className="compare-reference-label">
								<GaugeIcon size={14} aria-hidden="true" />
								Expected answer
							</p>
							<div className="compare-reference-answer">
								<AnswerText text={evaluationCase.expected_answer} />
							</div>
							{expectedSourcePaths.length > 0 && (
								<ul className="compare-reference-sources">
									{expectedSourcePaths.map((path) => (
										<li key={path} className="tag tag-mono">
											<DocumentIcon size={12} aria-hidden="true" />
											{path}
										</li>
									))}
								</ul>
							)}
						</div>
					</section>
					<Section
						icon={ScaleIcon}
						title={`Answers of ${contenders.length} contenders`}
						titleId="compare-answers-title"
					>
						<div className="compared-answers">
							{contenders.map((contender) => (
								<ContenderAnswer
									key={contender.contender_id}
									title={names.get(contender.contender_id) ?? ""}
									isBaseline={contender.contender_id === baselineContenderId}
									auditLink={{
										experimentId,
										caseId: evaluationCase.case_id,
										search: {
											...auditSearch,
											contender: contender.contender_id,
										},
									}}
									inspected={inspectedRun(
										caseResult,
										contender.contender_id,
										rule,
										evaluators,
									)}
								/>
							))}
						</div>
					</Section>
				</>
			)}
		</SideDrawer>
	);
}
