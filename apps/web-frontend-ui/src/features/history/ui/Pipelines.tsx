import {
	CircleCheck,
	Eye,
	FileText,
	Filter,
	MessageSquare,
	Search,
	Target,
	Workflow,
	Wrench,
} from "lucide-react";
import { Fragment, useState } from "react";
import { ProvenanceList } from "@/features/providers";
import { strategyInfo } from "@/features/strategies";
import {
	formatCost,
	formatDetailValue,
	formatInt,
	formatMs,
	formatScore,
	formatSeconds,
} from "@/shared/lib/format";
import { placeholderKeys } from "@/shared/lib/placeholder-keys";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	buildAnswerPrompt,
	MAX_ANSWER_PASSAGE_CHARS,
} from "../model/answer-prompt";
import {
	characterCount,
	describePassageText,
	describeRailRun,
} from "../model/run-descriptions";
import { percentOf } from "../model/run-metrics";
import {
	buildCandidateRows,
	buildFlow,
	buildSignalStages,
	citedPaths,
	contextForClipboard,
	detailText,
	EARLIER_CALL_NOTES,
	FUNNEL_EXPLANATIONS,
	splitStepName,
	toolCallsOf,
	truncationNote,
} from "../model/run-trace";
import type {
	CandidateRow,
	FlowNode,
	FlowStage,
	RAGResult,
	RetrievedChunk,
	RunFocus,
	RunView,
	ScoreSignal,
	StrategyName,
	StrategyRun,
	TraceStep,
} from "../model/run-types";
import { comparesIndexes, findRun, runKeyFor } from "../model/strategy-runs";
import { AnswerText } from "./AnswerText";
import { Walkthrough } from "./Walkthrough";

const BAR_DECIMAL_PLACES = 1;
const AGENTIC_STRATEGY: StrategyName = "agentic";
const PENDING_SKELETON_NODES = 4;
const PENDING_SKELETON_WIDTHS = ["100%", "94%", "97%", "62%"];

export interface PipelineFocusActions {
	onFocusStrategy: (strategy: StrategyName) => void;
	onFocusIndex: (indexId: string) => void;
}

interface PipelinesProps extends PipelineFocusActions {
	view: RunView;
	focus: RunFocus;
}

const barStyle = (percent: number) => ({
	width: `${percent.toFixed(BAR_DECIMAL_PLACES)}%`,
});

function FlowNodeCard({ node }: { node: FlowNode }) {
	const usesLlm = node.kind === "llm" || node.kind === "answer";
	return (
		<div className="flow-node" data-kind={node.kind}>
			<div className="flow-node-head">
				<code className="flow-step-name">{node.step.step}</code>
				{usesLlm && <span className="flow-tag">LLM</span>}
			</div>
			<p className="flow-label">{node.label}</p>
			{node.count && (
				<p
					className={`flow-count${node.kind === "answer" ? " is-context" : ""}`}
				>
					{node.count}
				</p>
			)}
			{node.note && <p className="flow-note">{node.note}</p>}
		</div>
	);
}

function FlowStageItem({ stage }: { stage: FlowStage }) {
	const isParallel = stage.nodes.length > 1;
	return (
		<li className={`flow-stage${isParallel ? " is-parallel" : ""}`}>
			{isParallel && (
				<p className="flow-parallel-label">{stage.nodes.length} in parallel</p>
			)}
			<div className="flow-stage-nodes">
				{stage.nodes.map((node) => (
					<FlowNodeCard key={node.key} node={node} />
				))}
			</div>
			<div className="flow-time">
				<span className="flow-ms">{formatMs(stage.latencyMs)}</span>
				<span className="flow-share" aria-hidden="true">
					<span style={barStyle(stage.sharePercent)} />
				</span>
			</div>
		</li>
	);
}

function Flow({ result }: { result: RAGResult }) {
	return (
		<section className="panel" aria-labelledby="flow-title">
			<div className="panel-head">
				<h3 className="panel-title" id="flow-title">
					<Workflow className="title-icon" aria-hidden="true" />
					How it ran
				</h3>
				<p className="hint">
					Every step the backend recorded, in order. The bar under each step is
					its share of the measured time.
				</p>
			</div>
			<ol className="flow">
				{buildFlow(result).map((stage, position) => (
					<Fragment key={stage.key}>
						{position > 0 && <li className="flow-arrow" aria-hidden="true" />}
						<FlowStageItem stage={stage} />
					</Fragment>
				))}
			</ol>
		</section>
	);
}

function SignalExtras({ chunk }: { chunk: RetrievedChunk }) {
	const { signals } = chunk;
	const hops = signals.graph_hops;
	return (
		<>
			{signals.evidence_verdict != null && (
				<span
					className="verdict"
					data-verdict={
						signals.evidence_verdict === "relevant" ? "relevant" : "other"
					}
				>
					{signals.evidence_verdict}
				</span>
			)}
			{hops != null && (
				<span className="tag">
					{hops === 0 ? "seed" : `${hops} hop${hops === 1 ? "" : "s"}`}
				</span>
			)}
			{signals.ranking_fallback && (
				<span className="tag tag-warn">fallback order</span>
			)}
		</>
	);
}

function SignalCell({
	row,
	signal,
}: {
	row: CandidateRow;
	signal: ScoreSignal;
}) {
	const entry = signal.entries.get(row.chunk.chunk_id);
	if (!entry) {
		return (
			<TableCell className="sig-cell">
				<span className="sig-absent" aria-hidden="true">
					·
				</span>
				<span className="sr-only">Not in this list</span>
			</TableCell>
		);
	}
	return (
		<TableCell className="sig-cell">
			<div className="sig">
				<span className="sig-rank">
					<span className="sr-only">rank </span>#{entry.rank}
				</span>
				<span className="sig-score">{signal.formatScore(entry.chunk)}</span>
				<span className="sig-bar" aria-hidden="true">
					<span
						style={barStyle(
							percentOf(signal.scoreOf(entry.chunk), signal.maximum),
						)}
					/>
				</span>
				<SignalExtras chunk={entry.chunk} />
			</div>
		</TableCell>
	);
}

function PassageTags({ chunk }: { chunk: RetrievedChunk }) {
	const { concept } = chunk;
	return (
		<ul className="tags">
			<li className="tag">trust: {concept.trust_tier}</li>
			<li className="tag">status: {concept.status}</li>
			{concept.is_stale && <li className="tag tag-warn">stale</li>}
		</ul>
	);
}

function PassageCell({
	row,
	truncatesAtLimit,
}: {
	row: CandidateRow;
	truncatesAtLimit: boolean;
}) {
	const { chunk } = row;
	const subtitle = [chunk.concept.title, chunk.heading_path]
		.filter(Boolean)
		.join(" › ");
	const judgeReason = chunk.signals.evidence_reason ?? "";
	return (
		<TableHead scope="row" className="cand-cell">
			<div className="cand">
				{row.contextRank !== null ? (
					<span className="ctx-rank" title="Position in the prompt">
						{row.contextRank}
					</span>
				) : (
					<span className="ctx-rank is-dropped" aria-hidden="true" />
				)}
				<div className="cand-body">
					<code className="cand-path">{chunk.concept_path}</code>
					{subtitle && <span className="cand-sub">{subtitle}</span>}
					<PassageTags chunk={chunk} />
					{judgeReason && (
						<p className="judge-reason">
							<span className="mono">judge:</span> {judgeReason}
						</p>
					)}
					<Collapsible>
						<CollapsibleTrigger>
							{describePassageText(row, truncatesAtLimit)}
						</CollapsibleTrigger>
						<CollapsibleContent>
							<pre className="code-block">{chunk.text}</pre>
						</CollapsibleContent>
					</Collapsible>
				</div>
			</div>
		</TableHead>
	);
}

function OutcomeCell({ row }: { row: CandidateRow }) {
	return (
		<TableCell className="outcome-cell">
			{row.contextRank !== null ? (
				<span className="outcome" data-outcome="context">
					To the model, #{row.contextRank}
				</span>
			) : (
				<span className="outcome" data-outcome="cut">
					Cut at {row.cutAt.toLowerCase()}
				</span>
			)}
		</TableCell>
	);
}

function Candidates({ result }: { result: RAGResult }) {
	const stages = buildSignalStages(result);
	const rows = buildCandidateRows(result, stages);
	const signals = stages.flatMap((stage) => stage.signals);
	const contextCount = rows.filter((row) => row.contextRank !== null).length;
	return (
		<section className="panel" aria-labelledby="candidates-title">
			<div className="panel-head">
				<h3 className="panel-title" id="candidates-title">
					<Filter className="title-icon" aria-hidden="true" />
					Candidates
				</h3>
				<p className="funnel-count">
					<strong>{formatInt(rows.length)}</strong> distinct passages listed,{" "}
					<span className="context-badge">
						{formatInt(contextCount)} reached the model
					</span>
					.
				</p>
				<p className="hint">
					{FUNNEL_EXPLANATIONS[result.strategy] ?? ""}
					{truncationNote(result)}
				</p>
				<p className="legend">
					<span className="legend-item">
						<span className="legend-swatch is-context" aria-hidden="true" />
						Sent to the model
					</span>
					<span className="legend-item">
						<span className="legend-swatch is-cut" aria-hidden="true" />
						Cut before the answer
					</span>
					<span className="legend-item">
						<span className="mono">#n</span> rank in that list
					</span>
				</p>
			</div>
			<Table variant="funnel" containerClassName="table-scroll-capped">
				<caption className="sr-only">
					Every candidate passage, its rank and score at each stage, and whether
					it reached the model
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead
							scope="col"
							rowSpan={2}
							className="cand-head"
							icon={FileText}
						>
							Passage
						</TableHead>
						{stages.map((stage) => (
							<TableHead
								key={stage.key}
								scope="colgroup"
								colSpan={stage.signals.length}
								className="stage-head"
							>
								{stage.label}
							</TableHead>
						))}
						<TableHead scope="col" rowSpan={2} icon={CircleCheck}>
							Outcome
						</TableHead>
					</TableRow>
					<TableRow>
						{signals.map((signal) => (
							<TableHead key={signal.key} scope="col" className="sig-head">
								{signal.label}
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{rows.map((row) => (
						<TableRow
							key={row.chunk.chunk_id}
							className={row.contextRank !== null ? "is-context" : "is-cut"}
						>
							<PassageCell
								row={row}
								truncatesAtLimit={result.strategy !== AGENTIC_STRATEGY}
							/>
							{signals.map((signal) => (
								<SignalCell key={signal.key} row={row} signal={signal} />
							))}
							<OutcomeCell row={row} />
						</TableRow>
					))}
				</TableBody>
			</Table>
		</section>
	);
}

function ToolCall({ step, position }: { step: TraceStep; position: number }) {
	const [, toolName] = splitStepName(step.step);
	const toolArguments = step.detail?.arguments;
	const argumentEntries =
		typeof toolArguments === "object" && toolArguments !== null
			? Object.entries(toolArguments)
			: [];
	const toolResult = detailText(step, "result");
	return (
		<li className="tool-call">
			<div className="tool-call-head">
				<span className="tool-index">{position + 1}</span>
				<code className="tool-name">{toolName ?? step.step}</code>
				<span className="flow-ms">{formatMs(step.latency_ms)}</span>
			</div>
			{argumentEntries.length > 0 && (
				<dl className="kv">
					{argumentEntries.map(([key, argumentValue]) => (
						<Fragment key={key}>
							<dt>{key}</dt>
							<dd>{formatDetailValue(argumentValue)}</dd>
						</Fragment>
					))}
				</dl>
			)}
			{toolResult && (
				<Collapsible>
					<CollapsibleTrigger>
						What the tool returned, {formatInt(characterCount(toolResult))}{" "}
						characters
					</CollapsibleTrigger>
					<CollapsibleContent>
						<pre className="code-block">{toolResult}</pre>
					</CollapsibleContent>
				</Collapsible>
			)}
		</li>
	);
}

function AgentTimeline({ result }: { result: RAGResult }) {
	const toolCalls = toolCallsOf(result);
	return (
		<section className="panel" aria-labelledby="tools-title">
			<div className="panel-head">
				<h3 className="panel-title" id="tools-title">
					<Wrench className="title-icon" aria-hidden="true" />
					Tool calls
				</h3>
				<p className="hint">
					The agent chooses each call after reading the previous result. Tool
					results are what entered its context; search results reach it as 500
					character snippets.
				</p>
			</div>
			{toolCalls.length ? (
				<ol className="tool-calls">
					{toolCalls.map((toolCall, position) => (
						<ToolCall
							key={toolCall.key}
							step={toolCall.step}
							position={position}
						/>
					))}
				</ol>
			) : (
				<p className="hint">The agent answered without calling any tool.</p>
			)}
		</section>
	);
}

function AgentPassages({ result }: { result: RAGResult }) {
	if (result.chunks.length === 0) return null;
	return (
		<section className="panel" aria-labelledby="agent-passages-title">
			<div className="panel-head">
				<h3 className="panel-title" id="agent-passages-title">
					<FileText className="title-icon" aria-hidden="true" />
					Passages the agent collected
				</h3>
				<p className="hint">
					In the order it found them. A concept it read in full counts as one
					passage.
				</p>
			</div>
			<Table variant="funnel">
				<caption className="sr-only">
					Passages the agent touched through its tools
				</caption>
				<TableHeader>
					<TableRow>
						<TableHead scope="col" className="cand-head" icon={FileText}>
							Passage
						</TableHead>
						<TableHead scope="col" icon={Search}>
							Found by
						</TableHead>
						<TableHead scope="col" icon={Target}>
							Score
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{result.chunks.map((chunk, position) => {
						const contextRank = position + 1;
						const row: CandidateRow = {
							chunk,
							contextRank,
							lastStageIndex: 0,
							bestRankInLastStage: contextRank,
							cutAt: "",
						};
						const foundBy = chunk.signals.found_by ?? "tool";
						return (
							<TableRow key={chunk.chunk_id} className="is-context">
								<PassageCell row={row} truncatesAtLimit={false} />
								<TableCell>
									<span className="tag tag-mono">{foundBy}</span>
								</TableCell>
								<TableCell className="sig-cell">
									<span className="sig-score">{formatScore(chunk.score)}</span>
								</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
		</section>
	);
}

function AnswerPanel({ result }: { result: RAGResult }) {
	const retrievedPaths = new Set(
		result.chunks.map((chunk) => chunk.concept_path),
	);
	const citations = citedPaths(result.answer.trim());
	return (
		<section className="panel panel-answer" aria-labelledby="answer-title">
			<div className="panel-head">
				<h3 className="panel-title" id="answer-title">
					<MessageSquare className="title-icon" aria-hidden="true" />
					Answer
				</h3>
			</div>
			<AnswerText answer={result.answer} />
			{citations.length ? (
				<div className="cited">
					<p className="eyebrow">Cited sources</p>
					<ul className="tags">
						{citations.map((conceptPath) =>
							retrievedPaths.has(conceptPath) ? (
								<li key={conceptPath} className="tag tag-mono">
									{conceptPath}
								</li>
							) : (
								<li key={conceptPath} className="tag tag-mono tag-warn">
									{conceptPath}, not among the passages
								</li>
							),
						)}
					</ul>
				</div>
			) : (
				<p className="hint">The answer cites no concept paths.</p>
			)}
		</section>
	);
}

function Message({ speaker, content }: { speaker: string; content: string }) {
	return (
		<div className="message">
			<div className="message-head">
				<span className="eyebrow">{speaker}</span>
				<span className="count">
					{formatInt(characterCount(content))} characters
				</span>
			</div>
			<pre className="code-block">{content}</pre>
		</div>
	);
}

async function copyToClipboard(result: RAGResult): Promise<string> {
	try {
		await navigator.clipboard.writeText(contextForClipboard(result));
		return "Copied";
	} catch {
		return "Copy failed. Select the text and copy it by hand.";
	}
}

function PromptPanel({ result }: { result: RAGResult }) {
	const [copyStatus, setCopyStatus] = useState("");
	if (result.strategy === AGENTIC_STRATEGY) {
		return (
			<section className="panel" aria-labelledby="prompt-title">
				<div className="panel-head">
					<h3 className="panel-title" id="prompt-title">
						<Eye className="title-icon" aria-hidden="true" />
						What the model saw
					</h3>
					<p className="hint">
						The agent builds its context turn by turn from the tool results
						above. The API does not return that conversation.
					</p>
				</div>
				<Message speaker="User" content={result.query} />
			</section>
		);
	}
	const userMessage = buildAnswerPrompt(
		result.query,
		result.chunks,
		new Date(result.created_at),
	);
	const earlierCall = EARLIER_CALL_NOTES[result.strategy];
	return (
		<section className="panel" aria-labelledby="prompt-title">
			<div className="panel-head">
				<h3 className="panel-title" id="prompt-title">
					<Eye className="title-icon" aria-hidden="true" />
					What the model saw
				</h3>
				<p className="hint">
					Rebuilt in the browser from the returned passages with the backend's
					answer template. Each passage is cut at{" "}
					{formatInt(MAX_ANSWER_PASSAGE_CHARS)} characters, as on the server.
					{earlierCall && ` ${earlierCall}`}
				</p>
			</div>
			<Collapsible className="prompt-disclosure">
				<CollapsibleTrigger>
					User message, {formatInt(characterCount(userMessage))} characters
				</CollapsibleTrigger>
				<CollapsibleContent>
					<div className="messages">
						<Message speaker="User" content={userMessage} />
					</div>
				</CollapsibleContent>
			</Collapsible>
			<div className="copy-row">
				<Button
					type="button"
					variant="quiet"
					onClick={() => void copyToClipboard(result).then(setCopyStatus)}
				>
					Copy the message
				</Button>
				<span className="hint" role="status">
					{copyStatus}
				</span>
			</div>
		</section>
	);
}

function IndexLine({ view, indexId }: { view: RunView; indexId: string }) {
	const description = view.indexDescriptions[indexId];
	return (
		<p className="pipeline-index">
			Index <code>{indexId}</code>
			{description && `, ${description}`}
		</p>
	);
}

function StrategyHeader({
	view,
	result,
}: {
	view: RunView;
	result: RAGResult;
}) {
	const strategy = strategyInfo(result.strategy);
	const usage = result.token_usage;
	const metrics = [
		["Latency", formatSeconds(result.latency_ms)],
		["Prompt tokens", formatInt(usage.prompt_tokens)],
		["Completion tokens", formatInt(usage.completion_tokens)],
		["Model calls", formatInt(usage.model_calls)],
		["Cost", formatCost(usage.cost_usd)],
		["Passages in context", formatInt(result.chunks.length)],
		["Model", result.model],
	];
	return (
		<header className="pipeline-head">
			<div className="pipeline-title-row">
				<h2 className="pipeline-title">{strategy.label}</h2>
				<code className="pipeline-id">{result.strategy}</code>
			</div>
			<p className="pipeline-desc">{strategy.description}</p>
			<IndexLine view={view} indexId={result.index_id} />
			<dl className="metric-strip">
				{metrics.map(([label, measurement]) => (
					<div key={label}>
						<dt>{label}</dt>
						<dd>{measurement}</dd>
					</div>
				))}
			</dl>
			<ProvenanceList providers={result.providers_used} />
		</header>
	);
}

function PipelineDetail({
	view,
	result,
}: {
	view: RunView;
	result: RAGResult;
}) {
	const runKey = runKeyFor(result.strategy, result.index_id);
	return (
		<>
			<StrategyHeader view={view} result={result} />
			<Walkthrough key={runKey} result={result} />
			<Flow result={result} />
			{result.strategy === AGENTIC_STRATEGY ? (
				<>
					<AgentTimeline result={result} />
					<AgentPassages result={result} />
				</>
			) : (
				<Candidates result={result} />
			)}
			<div className="pipeline-pair">
				<AnswerPanel result={result} />
				<PromptPanel key={runKey} result={result} />
			</div>
			<Collapsible className="raw-trace">
				<CollapsibleTrigger>
					Raw trace, {result.trace.length} steps as JSON
				</CollapsibleTrigger>
				<CollapsibleContent>
					<pre className="code-block">
						{JSON.stringify(result.trace, null, 2)}
					</pre>
				</CollapsibleContent>
			</Collapsible>
		</>
	);
}

function PendingDetail({ view, run }: { view: RunView; run: StrategyRun }) {
	const strategy = strategyInfo(run.strategy);
	const isFailed = run.status === "failed";
	const title = (
		<div className="pipeline-title-row">
			<h2 className="pipeline-title">{strategy.label}</h2>
			<code className="pipeline-id">{run.strategy}</code>
		</div>
	);
	if (isFailed) {
		return (
			<>
				<header className="pipeline-head">
					{title}
					<IndexLine view={view} indexId={run.index_id} />
				</header>
				<Alert showsIcon={false}>
					<strong>This run failed.</strong>
					<span>{run.error || "No error message was returned."}</span>
				</Alert>
			</>
		);
	}
	return (
		<>
			<header className="pipeline-head" aria-busy="true">
				{title}
				<IndexLine view={view} indexId={run.index_id} />
				<p className="pipeline-desc">
					{run.status === "running"
						? "Running now. Its internals appear here as soon as it finishes."
						: "Queued. It runs after the runs before it."}
				</p>
			</header>
			<div className="flow flow-skeleton" aria-hidden="true">
				{placeholderKeys(PENDING_SKELETON_NODES).map((placeholderKey) => (
					<span key={placeholderKey} className="skeleton skeleton-node" />
				))}
			</div>
			<div className="skeleton-lines" aria-hidden="true">
				{PENDING_SKELETON_WIDTHS.map((width) => (
					<span key={width} className="skeleton" style={{ width }} />
				))}
			</div>
		</>
	);
}

function IndexRail({
	view,
	focus,
	onFocusIndex,
}: {
	view: RunView;
	focus: RunFocus;
	onFocusIndex: (indexId: string) => void;
}) {
	if (!comparesIndexes(view)) return null;
	return (
		<div className="index-rail">
			<p className="eyebrow">Index</p>
			<fieldset className="view-tabs index-tabs">
				<legend className="sr-only">Index</legend>
				{view.indexIds.map((indexId) => (
					<button
						key={indexId}
						type="button"
						className="view-tab"
						aria-pressed={indexId === focus.indexId}
						title={view.indexDescriptions[indexId] ?? ""}
						onClick={() => onFocusIndex(indexId)}
					>
						{indexId}
						<span className="index-tab-meta">
							{describeRailRun(
								findRun(view, { strategy: focus.strategy, indexId }),
							)}
						</span>
					</button>
				))}
			</fieldset>
		</div>
	);
}

export function Pipelines({
	view,
	focus,
	onFocusStrategy,
	onFocusIndex,
}: PipelinesProps) {
	const run = findRun(view, focus);
	return (
		<>
			<div className="rails">
				<nav className="pipeline-rail" aria-label="Architecture">
					{view.strategies.map((strategy) => {
						const strategyRun = findRun(view, {
							strategy,
							indexId: focus.indexId,
						});
						return (
							<button
								key={strategy}
								type="button"
								className="rail-btn"
								data-status={strategyRun?.status ?? "pending"}
								aria-pressed={strategy === focus.strategy}
								onClick={() => onFocusStrategy(strategy)}
							>
								<span className="rail-label">
									{strategyInfo(strategy).label}
								</span>
								<span className="rail-meta">
									{describeRailRun(strategyRun)}
								</span>
							</button>
						);
					})}
				</nav>
				<IndexRail view={view} focus={focus} onFocusIndex={onFocusIndex} />
			</div>
			<div className="pipeline-view">
				{run?.result ? (
					<PipelineDetail view={view} result={run.result} />
				) : (
					run && <PendingDetail view={view} run={run} />
				)}
			</div>
		</>
	);
}
