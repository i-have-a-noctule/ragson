import {
	CircleAlert,
	Clock,
	Coins,
	FileText,
	ListChecks,
	MessageSquare,
	Scale,
	Target,
} from "lucide-react";
import { Fragment } from "react";
import { useStrategyDirectory } from "@/features/strategies";
import { categoryLabel } from "@/features/testsets";
import { formatCost, formatScore } from "@/shared/lib/format";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Panel, PanelGrid } from "@/shared/ui/Panel";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import type { ExperimentDetailSearch } from "../model/experiment-detail-search";
import type {
	Contender,
	EvaluationCaseResult,
	Experiment,
} from "../model/experiment-types";
import {
	type InspectedRun,
	inspectedRun,
	QUESTION_VERDICT_LABELS,
	type QuestionRow,
	type QuestionVerdict,
	questionRows,
	type ScoreRow,
} from "../model/question-inspector";
import { formatStageTime } from "../model/stage-latency";
import { contenderLabel, type ScoringRule } from "../model/tournament";

function VerdictDot({
	verdict,
	label,
}: {
	verdict: QuestionVerdict;
	label: string;
}) {
	return (
		<span
			className="verdict-dot"
			data-verdict={verdict}
			title={`${label}: ${QUESTION_VERDICT_LABELS[verdict]}`}
		>
			<span className="sr-only">
				{label}: {QUESTION_VERDICT_LABELS[verdict]}
			</span>
		</span>
	);
}

function QuestionList({
	rows,
	contenders,
	selectedCaseId,
	onSelect,
}: {
	rows: readonly QuestionRow[];
	contenders: readonly Contender[];
	selectedCaseId: string;
	onSelect: (caseId: string) => void;
}) {
	const directory = useStrategyDirectory();
	return (
		<Table containerClassName="table-scroll-capped question-list">
			<caption className="sr-only">
				Questions with the verdict of each contender
			</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col" icon={ListChecks}>
						Verdicts
					</TableHead>
					<TableHead scope="col" icon={FileText}>
						Question
					</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{rows.map((row, position) => {
					const startsCategory =
						row.category !== null &&
						row.category !== rows[position - 1]?.category;
					return (
						<Fragment key={row.caseId}>
							{startsCategory && row.category && (
								<TableRow className="category-row">
									<TableHead scope="colgroup" colSpan={2}>
										{categoryLabel(row.category)}
									</TableHead>
								</TableRow>
							)}
							<TableRow
								data-selected={row.caseId === selectedCaseId || undefined}
								aria-selected={row.caseId === selectedCaseId}
							>
								<TableCell className="verdict-dots">
									{contenders.map((contender, contenderPosition) => (
										<VerdictDot
											key={contender.contender_id}
											verdict={
												row.verdicts[contender.contender_id] ?? "pending"
											}
											label={`${contenderPosition + 1}. ${contenderLabel(contender, directory)}`}
										/>
									))}
								</TableCell>
								<TableCell>
									<button
										type="button"
										className="question-row-button"
										onClick={() => onSelect(row.caseId)}
									>
										{row.question}
									</button>
								</TableCell>
							</TableRow>
						</Fragment>
					);
				})}
			</TableBody>
		</Table>
	);
}

function ContenderSwitch({
	contenders,
	selectedContenderId,
	onSelect,
}: {
	contenders: readonly Contender[];
	selectedContenderId: string;
	onSelect: (contenderId: string) => void;
}) {
	const directory = useStrategyDirectory();
	return (
		<div
			className="segmented segmented-compact"
			role="radiogroup"
			aria-label="Contender"
		>
			{contenders.map((contender, position) => (
				<label key={contender.contender_id}>
					<input
						type="radio"
						name="experiment_inspected_contender"
						checked={contender.contender_id === selectedContenderId}
						onChange={() => onSelect(contender.contender_id)}
					/>
					<span className="mc-mono">{position + 1}</span>
					{contenderLabel(contender, directory)}
				</label>
			))}
		</div>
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
								<CircleAlert size={12} aria-hidden="true" />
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

function InspectorHeading({
	icon: Icon,
	children,
}: {
	icon: typeof FileText;
	children: string;
}) {
	return (
		<h3 className="inspector-heading">
			<Icon size={14} aria-hidden="true" />
			{children}
		</h3>
	);
}

function RunInspector({ inspected }: { inspected: InspectedRun }) {
	return (
		<>
			<div className="inspector-part">
				<InspectorHeading icon={MessageSquare}>
					{`Answer · ${QUESTION_VERDICT_LABELS[inspected.verdict]}`}
				</InspectorHeading>
				{inspected.answer === null ? (
					<p className="hint">
						No answer: {inspected.runError ?? "the run did not finish"}
					</p>
				) : (
					<p className="inspector-answer">{inspected.answer}</p>
				)}
			</div>
			{inspected.judgeRows.length > 0 && (
				<div className="inspector-part">
					<InspectorHeading icon={Scale}>Judge</InspectorHeading>
					<ScoreRows rows={inspected.judgeRows} />
				</div>
			)}
			{inspected.metricRows.length > 0 && (
				<div className="inspector-part">
					<InspectorHeading icon={Target}>Metrics</InspectorHeading>
					<ScoreRows rows={inspected.metricRows} />
					<p className="hint">Hover a metric for the reason of its value.</p>
				</div>
			)}
			{inspected.passages.length > 0 && (
				<Collapsible className="inspector-part">
					<CollapsibleTrigger>
						{`${inspected.passages.length} passages sent to the model`}
					</CollapsibleTrigger>
					<CollapsibleContent>
						<ol className="inspector-passages scroll-visible">
							{inspected.passages.map((passage) => (
								<li key={passage.chunkId}>
									<span className="mc-mono mc-sub">
										{passage.sourcePath} · score {formatScore(passage.score)}
									</span>
									<p className="inspector-passage-text">{passage.text}</p>
								</li>
							))}
						</ol>
					</CollapsibleContent>
				</Collapsible>
			)}
			{inspected.latencyMs !== null && (
				<div className="inspector-part">
					<InspectorHeading icon={Clock}>
						{`Latency · ${formatStageTime(inspected.latencyMs)}`}
					</InspectorHeading>
					<dl className="inspector-scores">
						{inspected.stageTimes.map((stage) => (
							<div key={stage.component}>
								<dt className="mc-mono">{stage.component}</dt>
								<dd className="mc-mono">
									{formatStageTime(stage.milliseconds)}
								</dd>
							</div>
						))}
						<div>
							<dt>
								<Coins size={12} aria-hidden="true" /> Cost
							</dt>
							<dd className="mc-mono">{formatCost(inspected.costUsd)}</dd>
						</div>
					</dl>
				</div>
			)}
		</>
	);
}

function QuestionInspector({
	caseResult,
	contenders,
	contenderId,
	rule,
	onSelectContender,
}: {
	caseResult: EvaluationCaseResult;
	contenders: readonly Contender[];
	contenderId: string;
	rule: ScoringRule;
	onSelectContender: (contenderId: string) => void;
}) {
	const inspected = inspectedRun(caseResult, contenderId, rule);
	const { case: evaluationCase } = caseResult;
	return (
		<div className="question-inspector">
			<div className="inspector-part">
				<p className="inspector-question">{evaluationCase.question}</p>
				<p className="hint">
					Expected:{" "}
					<span className="inspector-expected">
						{evaluationCase.expected_answer}
					</span>
				</p>
				{(evaluationCase.expected_source_paths ?? []).length > 0 && (
					<p className="hint mc-mono">
						{(evaluationCase.expected_source_paths ?? []).join(" · ")}
					</p>
				)}
			</div>
			{contenders.length > 1 && (
				<ContenderSwitch
					contenders={contenders}
					selectedContenderId={contenderId}
					onSelect={onSelectContender}
				/>
			)}
			{inspected ? (
				<RunInspector inspected={inspected} />
			) : (
				<p className="hint">This contender has no run for this question.</p>
			)}
		</div>
	);
}

interface QuestionsViewProps {
	experiment: Experiment;
	rule: ScoringRule;
	questionId: string | undefined;
	contenderId: string | undefined;
	onSearch: (next: Partial<ExperimentDetailSearch>) => void;
}

/** What each contender answered and why it got its score: a question list and an inspector. */
export function QuestionsView({
	experiment,
	rule,
	questionId,
	contenderId,
	onSearch,
}: QuestionsViewProps) {
	const { contenders, cases } = experiment;
	const rows = questionRows(experiment, rule);
	if (rows.length === 0)
		return (
			<EmptyState icon={FileText} title="No questions">
				This experiment has no questions to inspect.
			</EmptyState>
		);
	const selectedCase =
		cases.find((caseResult) => caseResult.case.case_id === questionId) ??
		cases.find((caseResult) => caseResult.case.case_id === rows[0].caseId);
	const selectedContenderId =
		contenders.find((contender) => contender.contender_id === contenderId)
			?.contender_id ?? contenders[0]?.contender_id;
	return (
		<PanelGrid label="Questions">
			<Panel
				icon={ListChecks}
				title={`Questions (${rows.length})`}
				titleId="experiment-questions-title"
				span={5}
			>
				<QuestionList
					rows={rows}
					contenders={contenders}
					selectedCaseId={selectedCase?.case.case_id ?? ""}
					onSelect={(caseId) => onSearch({ question: caseId })}
				/>
				<p className="hint">
					One dot per contender: violet correct, coral wrong or failed, a ring
					not judged.
				</p>
			</Panel>
			<Panel
				icon={FileText}
				title="Inspector"
				titleId="experiment-inspector-title"
				span={7}
			>
				{selectedCase && selectedContenderId ? (
					<QuestionInspector
						caseResult={selectedCase}
						contenders={contenders}
						contenderId={selectedContenderId}
						rule={rule}
						onSelectContender={(nextContenderId) =>
							onSearch({ contender: nextContenderId })
						}
					/>
				) : (
					<p className="hint">Select a question.</p>
				)}
			</Panel>
		</PanelGrid>
	);
}
