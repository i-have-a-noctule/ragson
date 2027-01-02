import { Tabs as TabsPrimitive } from "radix-ui";
import { useCopyText } from "@/shared/hooks/useCopyText";
import { formatPercent } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import {
	CheckIcon,
	ClockIcon,
	CoinsIcon,
	CopyIcon,
	CpuIcon,
	FilterIcon,
	GaugeIcon,
	HashIcon,
	LogInIcon,
	LogOutIcon,
} from "@/shared/ui/icons";
import { StatTile, StatTiles } from "@/shared/ui/StatTile";
import { AUDIT_TABS, type AuditTab } from "../model/experiment-detail-search";
import type { AuditStage } from "../model/experiment-types";
import {
	type AuditItem,
	stageDescription,
	stageFlow,
	stageLabel,
	stationTone,
	unitWord,
	usageFacts,
} from "../model/run-audit";
import { formatStageTime } from "../model/stage-latency";
import { toolCallViewOf } from "../model/tool-calls";
import { AnswerText } from "./AnswerText";
import { AuditThreads } from "./AuditThreads";
import { ToolCallDetail } from "./ToolCallDetail";

interface AuditInspectorProps {
	stages: readonly AuditStage[];
	index: number;
	question: string;
	correctness: number | null;
	tab: AuditTab;
	onTabChange: (tab: AuditTab) => void;
}

const isAuditTab = (value: string): value is AuditTab =>
	AUDIT_TABS.some((tab) => tab === value);

function ItemList({ items }: { items: readonly AuditItem[] }) {
	if (items.length === 0)
		return <p className="hint">Nothing here for this step.</p>;
	return (
		<ol className="audit-item-list">
			{items.map((item) => (
				<li key={item.id} className="audit-item">
					<span className="audit-item-rank mc-mono">
						{item.passage?.rank ?? ""}
					</span>
					<div className="audit-item-body">
						<span className="audit-item-label mc-mono">{item.label}</span>
						{item.passage && (
							<p className="audit-item-text">{item.passage.text}</p>
						)}
					</div>
					{item.detail && (
						<span className="audit-item-detail mc-mono">{item.detail}</span>
					)}
				</li>
			))}
		</ol>
	);
}

function RawStage({ stage }: { stage: AuditStage }) {
	const { outcome, copy } = useCopyText();
	const json = JSON.stringify(stage, null, 2);
	return (
		<div className="audit-raw">
			<Button type="button" variant="text" onClick={() => void copy(json)}>
				{outcome === "copied" ? (
					<CheckIcon size={14} aria-hidden="true" />
				) : (
					<CopyIcon size={14} aria-hidden="true" />
				)}
				{outcome === "copied"
					? "Copied"
					: outcome === "failed"
						? "Copy failed"
						: "Copy JSON"}
			</Button>
			<pre className="prompt-text scroll-visible">{json}</pre>
		</div>
	);
}

/** The selected step: what it did, its totals, the threads from its input to its output, the data. */
export function AuditInspector({
	stages,
	index,
	question,
	correctness,
	tab,
	onTabChange,
}: AuditInspectorProps) {
	const stage = stages[index];
	const flow = stageFlow(stages, index, question);
	const usage = usageFacts(stage);
	const toolCall = toolCallViewOf(stage);
	const titleId = `audit-step-${index}`;
	const visibleTab =
		tab === "dropped" && flow.dropped.length === 0 ? "output" : tab;
	return (
		<section className="audit-inspector" aria-labelledby={titleId}>
			<div className="audit-inspector-head">
				<div>
					<p className="audit-inspector-step">
						<span className="audit-dot" data-tone={stationTone(stage)} />
						<span className="mc-mono">{stage.step}</span>
					</p>
					<h2 id={titleId}>{stageLabel(stage)}</h2>
					<p className="audit-inspector-does">{stageDescription(stage)}</p>
				</div>
				<div className="audit-chips">
					{usage.model && (
						<span className="audit-chip">
							<CpuIcon size={12} aria-hidden="true" />
							{usage.model}
						</span>
					)}
					{usage.tokens && (
						<span className="audit-chip">
							<HashIcon size={12} aria-hidden="true" />
							{usage.tokens}
						</span>
					)}
					{usage.cost && (
						<span className="audit-chip">
							<CoinsIcon size={12} aria-hidden="true" />
							{usage.cost}
						</span>
					)}
				</div>
			</div>
			<StatTiles label={`Totals of ${stageLabel(stage)}`}>
				<StatTile
					icon={LogInIcon}
					label="In"
					value={flow.input.length}
					note={unitWord(flow.input.length, flow.inputUnit)}
				/>
				<StatTile
					icon={LogOutIcon}
					label="Out"
					value={flow.output.length}
					note={unitWord(flow.output.length, flow.outputUnit)}
				/>
				{flow.dropped.length > 0 && (
					<StatTile
						icon={FilterIcon}
						label={flow.droppedLabel}
						value={flow.dropped.length}
						note={unitWord(flow.dropped.length, flow.droppedUnit)}
					/>
				)}
				{stage.latency_ms !== null && stage.latency_ms !== undefined && (
					<StatTile
						icon={ClockIcon}
						label="Time"
						value={formatStageTime(stage.latency_ms)}
					/>
				)}
				{stage.kind === "answer" && correctness !== null && (
					<StatTile
						icon={GaugeIcon}
						label="Correct"
						value={formatPercent(correctness)}
					/>
				)}
			</StatTiles>
			{stage.note && <p className="hint">{stage.note}</p>}
			{toolCall && <ToolCallDetail call={toolCall} />}
			{!stage.tool_error && <AuditThreads key={index} flow={flow} />}
			<TabsPrimitive.Root
				value={visibleTab}
				onValueChange={(value) => {
					if (isAuditTab(value)) onTabChange(value);
				}}
			>
				<TabsPrimitive.List
					className="view-tabs view-tabs-line"
					aria-label={`Data of ${stageLabel(stage)}`}
				>
					<TabsPrimitive.Trigger value="output" className="view-tab">
						Output
						<span className="view-tab-count">{flow.output.length}</span>
					</TabsPrimitive.Trigger>
					<TabsPrimitive.Trigger value="input" className="view-tab">
						Input
						<span className="view-tab-count">{flow.input.length}</span>
					</TabsPrimitive.Trigger>
					{flow.dropped.length > 0 && (
						<TabsPrimitive.Trigger value="dropped" className="view-tab">
							{flow.droppedLabel}
							<span className="view-tab-count">{flow.dropped.length}</span>
						</TabsPrimitive.Trigger>
					)}
					<TabsPrimitive.Trigger value="raw" className="view-tab">
						Raw
						<span className="view-tab-count">JSON</span>
					</TabsPrimitive.Trigger>
				</TabsPrimitive.List>
				<TabsPrimitive.Content value="output" className="audit-tab">
					{stage.kind === "prompt" && stage.prompt ? (
						<pre className="prompt-text scroll-visible">
							{stage.prompt.data}
						</pre>
					) : stage.kind === "answer" && stage.answer ? (
						<>
							<AnswerText text={stage.answer} />
							<ItemList items={flow.output} />
						</>
					) : (
						<ItemList items={flow.output} />
					)}
				</TabsPrimitive.Content>
				<TabsPrimitive.Content value="input" className="audit-tab">
					<ItemList items={flow.input} />
				</TabsPrimitive.Content>
				{flow.dropped.length > 0 && (
					<TabsPrimitive.Content value="dropped" className="audit-tab">
						<ItemList items={flow.dropped} />
					</TabsPrimitive.Content>
				)}
				<TabsPrimitive.Content value="raw" className="audit-tab">
					<RawStage stage={stage} />
				</TabsPrimitive.Content>
			</TabsPrimitive.Root>
		</section>
	);
}
