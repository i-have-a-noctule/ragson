import { ArrowLeft, ArrowRight } from 'lucide-react';
import { type CSSProperties, type KeyboardEvent, useEffect, useState } from 'react';
import { AnswerText } from '@/components/shared/AnswerText';
import { PlaybackLabel, playbackLabelOf, playbackStateOf } from '@/components/shared/PlaybackLabel';
import { formatMs } from '@/lib/format';
import { prefersReducedMotion } from '@/lib/motion';
import {
	type GraphConcept,
	type PassageInfo,
	type RankedEntry,
	type RankedList,
	type Walkthrough as WalkthroughModel,
	type WalkthroughStage,
	appearanceIn,
	buildWalkthrough,
} from '@/lib/run/walkthrough';
import type { RAGResult } from '@/lib/schemas';

const STAGE_DURATION_MS = 5200;
const REORDER_STAGE_DURATION_MS = 7600;
const VECTOR_BAR_COUNT = 16;
const VECTOR_BAR_MIN_PERCENT = 18;
const VECTOR_BAR_RANGE_PERCENT = 82;
const VECTOR_SAMPLE_STRIDE = 7;
const INSPECTOR_TEXT_CHARS = 640;
const GRAPH_WIDTH = 640;
const GRAPH_HEIGHT = 380;
const GRAPH_SEED_RADIUS = 92;
const GRAPH_NEIGHBOR_RADIUS = 168;
const GRAPH_HORIZONTAL_STRETCH = 1.45;
const GRAPH_NEIGHBOR_ANGLE_OFFSET = 0.3;
const GRAPH_LABEL_CHARS = 22;
const GRAPH_LABEL_OFFSET_PX = 26;
const SELECTED_NODE_RADIUS = 13;
const NODE_RADIUS = 9;
const REORDERING_KINDS = new Set(['rerank', 'judge']);
const STAGE_NAVIGATION_KEYS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

type CustomProperties = CSSProperties & Record<`--${string}`, string | number>;

interface StageContext {
	walkthrough: WalkthroughModel;
	result: RAGResult;
	selectedPassageId: string | null;
	onSelectPassage: (passageId: string) => void;
}

const stageDuration = (stage: WalkthroughStage) =>
	REORDERING_KINDS.has(stage.kind) ? REORDER_STAGE_DURATION_MS : STAGE_DURATION_MS;

const conceptName = (conceptPath: string) => (conceptPath.split('/').at(-1) ?? conceptPath).replace(/\.md$/, '');

const clipLabel = (text: string, limit: number) => (text.length > limit ? `${text.slice(0, limit - 1)}…` : text);

const followingAttribute = (passageId: string, selectedPassageId: string | null) =>
	passageId === selectedPassageId ? '' : undefined;

function QueryVector({ text }: { text: string }) {
	return (
		<div className="wt-vector" aria-hidden="true">
			{Array.from({ length: VECTOR_BAR_COUNT }, (_, barIndex) => {
				const characterCode = text.charCodeAt((barIndex * VECTOR_SAMPLE_STRIDE) % Math.max(text.length, 1)) || 0;
				const heightPercent = VECTOR_BAR_MIN_PERCENT + (characterCode % VECTOR_BAR_RANGE_PERCENT);
				const style: CustomProperties = { '--order': barIndex, '--bar': `${heightPercent}%` };
				return <span key={barIndex} style={style} />;
			})}
		</div>
	);
}

function QuestionPanel({ stage, result }: { stage: WalkthroughStage; result: RAGResult }) {
	const question = stage.question?.text ?? result.query;
	const embeds = result.strategy !== 'agentic' && stage.id === 'question';
	return (
		<div className={`wt-question-flow${embeds ? '' : ' is-plain'}`}>
			<p className="wt-question">{question}</p>
			{embeds && (
				<>
					<div className="wt-arrow" aria-hidden="true" />
					<QueryVector text={question} />
					<p className="wt-vector-caption">query vector</p>
				</>
			)}
		</div>
	);
}

function VariantsPanel({ stage }: { stage: WalkthroughStage }) {
	return (
		<div className="wt-variants">
			<p className="wt-question">{stage.question?.text ?? ''}</p>
			<ol className="wt-variant-list">
				{(stage.question?.variants ?? []).map((variant, position) => (
					<li key={position} className="wt-variant" style={{ '--order': position + 1 } as CustomProperties}>
						<span className="flow-tag">LLM</span>
						<span>{variant}</span>
					</li>
				))}
			</ol>
		</div>
	);
}

function movementOf(entry: RankedEntry): { shift: number; text: string } {
	const shift = entry.previousRank === null ? 0 : entry.previousRank - entry.rank;
	if (shift > 0) return { shift, text: `up ${shift}` };
	if (shift < 0) return { shift, text: `down ${-shift}` };
	return { shift, text: '' };
}

interface EntryProps {
	entry: RankedEntry;
	passage: PassageInfo | undefined;
	order: number;
	context: StageContext;
}

function Entry({ entry, passage, order, context }: EntryProps) {
	const conceptPath = passage?.conceptPath ?? entry.passageId;
	const label = passage?.label && passage.label !== conceptPath ? passage.label : '';
	const movement = movementOf(entry);
	const outcomeText = entry.outcome === 'cut' ? ', cut' : entry.outcome === 'kept' ? ', kept' : '';
	const style: CustomProperties = { '--order': order, '--shift': movement.shift, '--bar': `${entry.barPercent.toFixed(1)}%` };
	return (
		<li
			className="wt-entry"
			data-passage={entry.passageId}
			data-outcome={entry.outcome}
			data-following={followingAttribute(entry.passageId, context.selectedPassageId)}
			style={style}
		>
			<button
				type="button"
				className="wt-entry-button"
				aria-label={`Rank ${entry.rank}, ${conceptPath}${outcomeText}. Follow this passage`}
				onClick={() => context.onSelectPassage(entry.passageId)}
			>
				<span className="wt-rank">{entry.rank}</span>
				<span className="wt-entry-body">
					<span className="wt-entry-path">{conceptPath}</span>
					{label && <span className="wt-entry-label">{label}</span>}
				</span>
				{entry.scoreLabel && (
					<span className="wt-score">
						<span className="wt-score-value">{entry.scoreLabel}</span>
						<span className="wt-score-bar" aria-hidden="true">
							<span />
						</span>
					</span>
				)}
				{movement.text && (
					<span className="wt-move" data-direction={movement.shift > 0 ? 'up' : 'down'}>
						{movement.text}
					</span>
				)}
				<span className="wt-tags">
					{entry.tags.map((tag, position) => (
						<span key={position} className="wt-tag" data-tone={tag.tone}>
							{tag.label}
						</span>
					))}
				</span>
			</button>
		</li>
	);
}

function ListCard({ list, listIndex, context }: { list: RankedList; listIndex: number; context: StageContext }) {
	return (
		<section className="wt-list-card" style={{ '--list-order': listIndex } as CustomProperties}>
			<header className="wt-list-head">
				<h4 className="wt-list-title">{list.title}</h4>
				{list.note && <p className="wt-list-note">{list.note}</p>}
			</header>
			<ol className="wt-list">
				{list.entries.map((entry, position) => (
					<Entry
						key={entry.passageId}
						entry={entry}
						passage={context.walkthrough.passages.get(entry.passageId)}
						order={position + listIndex * 2}
						context={context}
					/>
				))}
			</ol>
			{list.hiddenCount > 0 && <p className="wt-list-more">and {list.hiddenCount} more not shown</p>}
		</section>
	);
}

function ListsPanel({ stage, context }: { stage: WalkthroughStage; context: StageContext }) {
	return (
		<div className="wt-lists" data-list-count={stage.lists.length}>
			{stage.lists.map((list, position) => (
				<ListCard key={position} list={list} listIndex={position} context={context} />
			))}
		</div>
	);
}

function graphPosition(index: number, count: number, radius: number, angleOffset: number) {
	const angle = angleOffset + (index / Math.max(count, 1)) * Math.PI * 2;
	return {
		x: GRAPH_WIDTH / 2 + Math.cos(angle) * radius * GRAPH_HORIZONTAL_STRETCH,
		y: GRAPH_HEIGHT / 2 + Math.sin(angle) * radius,
	};
}

interface GraphNodeProps {
	concept: GraphConcept;
	position: { x: number; y: number };
	order: number;
	showsLabel: boolean;
	selectedPassageId: string | null;
}

function GraphNode({ concept, position, order, showsLabel, selectedPassageId }: GraphNodeProps) {
	return (
		<g
			className="wt-graph-node"
			data-hops={concept.hops}
			data-selected={concept.isSelected}
			data-passage={concept.passageId}
			data-following={followingAttribute(concept.passageId, selectedPassageId)}
			style={{ '--order': order } as CustomProperties}
		>
			<title>{`${concept.conceptPath}${concept.isSelected ? ', reaches the prompt' : ''}`}</title>
			<circle cx={position.x.toFixed(1)} cy={position.y.toFixed(1)} r={concept.isSelected ? SELECTED_NODE_RADIUS : NODE_RADIUS} />
			{showsLabel && (
				<text className="wt-graph-label" x={position.x.toFixed(1)} y={(position.y + GRAPH_LABEL_OFFSET_PX).toFixed(1)} textAnchor="middle">
					{clipLabel(conceptName(concept.conceptPath), GRAPH_LABEL_CHARS)}
				</text>
			)}
		</g>
	);
}

function ConceptButtons({ concepts, context }: { concepts: GraphConcept[]; context: StageContext }) {
	return (
		<ul className="wt-concepts">
			{concepts.map((concept) => (
				<li key={concept.passageId}>
					<button
						type="button"
						className="wt-concept"
						data-passage={concept.passageId}
						data-selected={concept.isSelected}
						data-following={followingAttribute(concept.passageId, context.selectedPassageId)}
						onClick={() => context.onSelectPassage(concept.passageId)}
					>
						{conceptName(concept.conceptPath)}
					</button>
				</li>
			))}
		</ul>
	);
}

function GraphPanel({ stage, context }: { stage: WalkthroughStage; context: StageContext }) {
	const graph = stage.graph;
	if (!graph) return null;
	const seeds = graph.concepts.filter((concept) => concept.hops === 0);
	const neighbors = graph.concepts.filter((concept) => concept.hops > 0);
	const center = { x: GRAPH_WIDTH / 2, y: GRAPH_HEIGHT / 2 };
	const seedPositions = seeds.map((_, index) => graphPosition(index, seeds.length, GRAPH_SEED_RADIUS, -Math.PI / 2));
	const neighborPositions = neighbors.map((_, index) =>
		graphPosition(index, neighbors.length, GRAPH_NEIGHBOR_RADIUS, -Math.PI / 2 + GRAPH_NEIGHBOR_ANGLE_OFFSET),
	);
	return (
		<div className="wt-graph">
			<svg
				className="wt-graph-svg"
				viewBox={`0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`}
				role="img"
				aria-label={`${seeds.length} seed concepts in the inner ring, ${neighbors.length} linked concepts in the outer ring`}
			>
				<ellipse className="wt-graph-ring" cx={center.x} cy={center.y} rx={GRAPH_SEED_RADIUS * GRAPH_HORIZONTAL_STRETCH} ry={GRAPH_SEED_RADIUS} />
				<ellipse
					className="wt-graph-ring is-outer"
					cx={center.x}
					cy={center.y}
					rx={GRAPH_NEIGHBOR_RADIUS * GRAPH_HORIZONTAL_STRETCH}
					ry={GRAPH_NEIGHBOR_RADIUS}
				/>
				{seedPositions.map((position, index) => (
					<line
						key={index}
						className="wt-graph-spoke"
						style={{ '--order': index } as CustomProperties}
						x1={center.x}
						y1={center.y}
						x2={position.x.toFixed(1)}
						y2={position.y.toFixed(1)}
					/>
				))}
				<g className="wt-graph-center">
					<rect x={center.x - 46} y={center.y - 16} width={92} height={32} rx={16} />
					<text x={center.x} y={center.y + 5} textAnchor="middle">
						question
					</text>
				</g>
				{seeds.map((concept, index) => (
					<GraphNode key={concept.passageId} concept={concept} position={seedPositions[index]} order={index} showsLabel selectedPassageId={context.selectedPassageId} />
				))}
				{neighbors.map((concept, index) => (
					<GraphNode
						key={concept.passageId}
						concept={concept}
						position={neighborPositions[index]}
						order={seeds.length + index}
						showsLabel={concept.isSelected}
						selectedPassageId={context.selectedPassageId}
					/>
				))}
			</svg>
			<div className="wt-graph-legend">
				<div>
					<p className="wt-list-title">Seeds, 0 hops</p>
					<ConceptButtons concepts={seeds} context={context} />
				</div>
				<div>
					<p className="wt-list-title">
						Linked, up to {graph.maxHops} {graph.maxHops === 1 ? 'hop' : 'hops'}
					</p>
					<ConceptButtons concepts={neighbors} context={context} />
				</div>
			</div>
		</div>
	);
}

function ToolPanel({ stage, context }: { stage: WalkthroughStage; context: StageContext }) {
	const toolCall = stage.toolCall;
	if (!toolCall) return null;
	const passageEntries: RankedEntry[] = toolCall.passageIds.map((passageId, index) => ({
		passageId,
		rank: index + 1,
		scoreLabel: '',
		barPercent: 0,
		previousRank: null,
		outcome: 'neutral',
		tags: [],
	}));
	return (
		<div className="wt-tool">
			<p className="wt-tool-call">
				<span className="flow-tag">LLM picks</span>
				<code>
					{toolCall.name}({toolCall.argumentsText})
				</code>
			</p>
			{passageEntries.length > 0 && (
				<ListCard list={{ title: 'What came back', note: '', entries: passageEntries, hiddenCount: 0 }} listIndex={0} context={context} />
			)}
			{toolCall.resultLines.length > 0 && <pre className="code-block wt-tool-result">{toolCall.resultLines.join('\n')}</pre>}
		</div>
	);
}

function AnswerPanel({ stage, context }: { stage: WalkthroughStage; context: StageContext }) {
	const cited = new Set(stage.answer?.citedPaths ?? []);
	return (
		<div className="wt-answer">
			<AnswerText answer={stage.answer?.text ?? ''} className="answer-text wt-answer-text" />
			<div>
				<p className="wt-list-title">Passages it had</p>
				<ol className="wt-sources">
					{context.result.chunks.map((chunk, index) => {
						const isCited = cited.has(chunk.concept_path);
						return (
							<li key={chunk.chunk_id}>
								<button
									type="button"
									className="wt-source"
									data-passage={chunk.chunk_id}
									data-cited={isCited}
									data-following={followingAttribute(chunk.chunk_id, context.selectedPassageId)}
									style={{ '--order': index } as CustomProperties}
									onClick={() => context.onSelectPassage(chunk.chunk_id)}
								>
									<span className="wt-rank">{index + 1}</span>
									{chunk.concept_path}
									<span className="wt-tag" data-tone={isCited ? 'relevant' : 'neutral'}>
										{isCited ? 'cited' : 'not cited'}
									</span>
								</button>
							</li>
						);
					})}
				</ol>
			</div>
		</div>
	);
}

function StagePanel({ stage, context }: { stage: WalkthroughStage; context: StageContext }) {
	switch (stage.kind) {
		case 'question':
			return stage.id === 'question' ? <QuestionPanel stage={stage} result={context.result} /> : <p className="wt-decision">{stage.caption}</p>;
		case 'variants':
			return <VariantsPanel stage={stage} />;
		case 'graph':
			return <GraphPanel stage={stage} context={context} />;
		case 'tool':
			return <ToolPanel stage={stage} context={context} />;
		case 'answer':
			return <AnswerPanel stage={stage} context={context} />;
		default:
			return <ListsPanel stage={stage} context={context} />;
	}
}

interface InspectorProps {
	walkthrough: WalkthroughModel;
	selectedPassageId: string | null;
	onGoToStage: (stageIndex: number) => void;
	onClear: () => void;
}

function Inspector({ walkthrough, selectedPassageId, onGoToStage, onClear }: InspectorProps) {
	const passage = selectedPassageId ? walkthrough.passages.get(selectedPassageId) : undefined;
	if (!selectedPassageId || !passage) {
		return <p className="hint wt-inspector-empty">Select any passage to follow it through every stage.</p>;
	}
	const journey = walkthrough.stages
		.map((stage, stageIndex) => ({ stage, stageIndex }))
		.filter(({ stage }) => stage.kind !== 'question' && stage.kind !== 'variants')
		.map(({ stage, stageIndex }) => appearanceIn(stage, stageIndex, selectedPassageId, passage));
	const text = passage.text.length > INSPECTOR_TEXT_CHARS ? `${passage.text.slice(0, INSPECTOR_TEXT_CHARS)}…` : passage.text;
	return (
		<>
			<div className="wt-inspector-head">
				<div>
					<p className="eyebrow">Following</p>
					<p className="wt-inspector-path">{passage.conceptPath}</p>
					{passage.label !== passage.conceptPath && <p className="hint">{passage.label}</p>}
				</div>
				<button type="button" className="btn btn-quiet" onClick={onClear}>
					Stop following
				</button>
			</div>
			<ol className="wt-journey">
				{journey.map((appearance) => (
					<li key={appearance.stageIndex}>
						<button
							type="button"
							className="wt-journey-step"
							data-outcome={appearance.outcome}
							onClick={() => onGoToStage(appearance.stageIndex)}
						>
							<span className="wt-journey-stage">{appearance.stage.nodeLabel}</span>
							<span className="wt-journey-summary">{appearance.summary}</span>
						</button>
					</li>
				))}
			</ol>
			{text && (
				<details className="disclosure">
					<summary>Passage text</summary>
					<pre className="code-block">{text}</pre>
				</details>
			)}
		</>
	);
}

function trackPosition(index: number, stageIndex: number): 'done' | 'current' | 'todo' {
	if (index < stageIndex) return 'done';
	return index === stageIndex ? 'current' : 'todo';
}

function Caption({ stage, stageIndex, stageCount }: { stage: WalkthroughStage; stageIndex: number; stageCount: number }) {
	return (
		<>
			<p className="explainer-step-count">
				Stage {stageIndex + 1} of {stageCount}
				{stage.usesLlm && <span className="flow-tag">LLM</span>}
				{stage.durationMs !== null && <span className="index-chip">{formatMs(stage.durationMs)}</span>}
			</p>
			<h4 className="explainer-caption-title">{stage.caption}</h4>
			<p className="explainer-caption-detail">{stage.detail}</p>
		</>
	);
}

export function Walkthrough({ result }: { result: RAGResult }) {
	const [walkthrough] = useState(() => buildWalkthrough(result));
	const [stageIndex, setStageIndex] = useState(0);
	const [isPlaying, setIsPlaying] = useState(() => !prefersReducedMotion());
	const [selectedPassageId, setSelectedPassageId] = useState<string | null>(null);
	const [entranceCount, setEntranceCount] = useState(0);
	const stageCount = walkthrough.stages.length;
	const stage = walkthrough.stages[stageIndex];
	const isAtEnd = stageIndex === stageCount - 1;

	const goToStage = (nextStageIndex: number, keepsPlaying: boolean) => {
		setStageIndex(Math.max(0, Math.min(nextStageIndex, stageCount - 1)));
		setIsPlaying(keepsPlaying);
		setEntranceCount((count) => count + 1);
	};

	useEffect(() => {
		if (!isPlaying) return;
		if (isAtEnd) {
			setIsPlaying(false);
			return;
		}
		const stageTimer = window.setTimeout(() => {
			setStageIndex((current) => current + 1);
			setEntranceCount((count) => count + 1);
		}, stageDuration(stage));
		return () => window.clearTimeout(stageTimer);
	}, [isPlaying, isAtEnd, stage]);

	const togglePlayback = () => {
		if (isPlaying) {
			setIsPlaying(false);
			return;
		}
		goToStage(isAtEnd ? 0 : stageIndex, true);
	};

	const selectPassage = (passageId: string | null) => {
		setSelectedPassageId((current) => (current === passageId ? null : passageId));
		setIsPlaying(false);
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		const offset = STAGE_NAVIGATION_KEYS[event.key];
		if (offset === undefined) return;
		event.preventDefault();
		goToStage(stageIndex + offset, false);
	};

	const selectedPassage = selectedPassageId ? walkthrough.passages.get(selectedPassageId) : undefined;
	const context: StageContext = { walkthrough, result, selectedPassageId, onSelectPassage: selectPassage };
	const playbackState = playbackStateOf(isPlaying, isAtEnd);
	const progressStyle: CustomProperties = { '--stage-duration': `${stageDuration(stage)}ms` };

	return (
		<section className="panel walkthrough" aria-labelledby="walkthrough-title" onKeyDown={handleKeyDown}>
			<div className="panel-head">
				<h3 className="panel-title" id="walkthrough-title">
					Watch it run
				</h3>
				<p className="hint">
					This run replayed stage by stage with its real candidates, scores and cuts. Select a stage, or any passage
					to follow it.
				</p>
			</div>
			<div className="explainer-stage-card wt-card">
				<ol className="wt-track" aria-label="Stages">
					{walkthrough.stages.map((trackStage, index) => {
						const position = trackPosition(index, stageIndex);
						const hasPassage =
							selectedPassageId !== null &&
							selectedPassage !== undefined &&
							appearanceIn(trackStage, index, selectedPassageId, selectedPassage).outcome !== 'absent';
						return (
							<li key={trackStage.id} className="wt-track-item" data-state={position}>
								<button
									type="button"
									className="wt-node"
									data-kind={trackStage.kind}
									data-has-passage={hasPassage ? '' : undefined}
									aria-current={position === 'current' ? 'step' : undefined}
									onClick={() => goToStage(index, false)}
								>
									<span className="wt-node-index">{index + 1}</span>
									<span className="wt-node-label">{trackStage.nodeLabel}</span>
								</button>
							</li>
						);
					})}
				</ol>
				<div key={`caption-${entranceCount}`} className="explainer-caption wt-caption is-entering" aria-live="polite">
					<Caption stage={stage} stageIndex={stageIndex} stageCount={stageCount} />
				</div>
				<div
					key={`progress-${entranceCount}-${isPlaying}`}
					className="wt-progress is-running"
					data-playing={isPlaying ? '' : undefined}
					style={progressStyle}
					aria-hidden="true"
				>
					<span />
				</div>
				<div key={`panel-${entranceCount}`} className="wt-panel is-entering" data-kind={stage.kind}>
					<StagePanel stage={stage} context={context} />
				</div>
				<div className="explainer-controls">
					<button type="button" className="player-button" aria-label="Previous stage" onClick={() => goToStage(stageIndex - 1, false)}>
						<ArrowLeft aria-hidden="true" />
					</button>
					<button type="button" className="player-button player-toggle" aria-label={playbackLabelOf(playbackState)} onClick={togglePlayback}>
						<PlaybackLabel playbackState={playbackState} />
					</button>
					<button type="button" className="player-button" aria-label="Next stage" onClick={() => goToStage(stageIndex + 1, false)}>
						<ArrowRight aria-hidden="true" />
					</button>
				</div>
				<div className="wt-inspector" aria-live="polite">
					<Inspector
						walkthrough={walkthrough}
						selectedPassageId={selectedPassageId}
						onGoToStage={(nextStageIndex) => goToStage(nextStageIndex, false)}
						onClear={() => selectPassage(null)}
					/>
				</div>
			</div>
		</section>
	);
}
