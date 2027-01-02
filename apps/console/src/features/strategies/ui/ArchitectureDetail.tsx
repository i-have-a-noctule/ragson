import { Tabs as TabsPrimitive } from "radix-ui";
import { useState } from "react";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	PlayIcon,
	RotateCcwIcon,
	SlidersIcon,
	WrenchIcon,
} from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import type { ModelCall, ModelCallPlan } from "../model/model-calls";
import {
	changedValues,
	draftsFor,
	type FieldDraft,
	fieldErrors,
	readFields,
} from "../model/parameter-fields";
import { changedCountOf, withoutStrategy } from "../model/parameter-overrides";
import {
	columnParameters,
	pipelineSummaryOf,
	STAGE_KIND_LABELS,
	unstagedParameters,
} from "../model/pipeline-stages";
import {
	type ArchitectureView,
	isArchitectureView,
} from "../model/strategies-search";
import type {
	ParameterSpec,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from "../model/strategy-types";
import { AgentToolList } from "./AgentToolList";
import { ArchitectureExplainer } from "./ArchitectureExplainer";
import { StrategyParameterSetting } from "./StrategyParameterSetting";

interface ArchitectureDetailProps {
	catalog: StrategyParameterCatalog;
	catalogs: readonly StrategyParameterCatalog[];
	overrides: StrategyParameterOverrides;
	callPlan: ModelCallPlan;
	view: ArchitectureView;
	onViewChange: (view: ArchitectureView) => void;
	onOverridesChange: (overrides: StrategyParameterOverrides) => void;
}

const defaultDraftOf = (spec: ParameterSpec): FieldDraft =>
	typeof spec.default === "boolean" ? spec.default : String(spec.default);

function PipelineFlow({
	catalog,
	callsByStage,
}: {
	catalog: StrategyParameterCatalog;
	callsByStage: ReadonlyMap<string, ModelCall>;
}) {
	return (
		<div
			className="pipeline-flow"
			role="img"
			aria-label={`${catalog.label} pipeline: ${pipelineSummaryOf(catalog)}`}
		>
			{catalog.pipeline.map((column) => (
				<span
					key={column.map((stage) => stage.id).join("+")}
					className="pipeline-flow-column"
				>
					{column.map((stage) => (
						<span
							key={stage.id}
							className="pipeline-flow-node"
							data-kind={stage.kind}
						>
							{stage.label}
							{callsByStage.has(stage.id) && (
								<span className="pipeline-flow-call">
									{callsByStage.get(stage.id)?.badge}
								</span>
							)}
						</span>
					))}
				</span>
			))}
		</div>
	);
}

export function ArchitectureDetail({
	catalog,
	catalogs,
	overrides,
	callPlan,
	view,
	onViewChange,
	onOverridesChange,
}: ArchitectureDetailProps) {
	const [drafts, setDrafts] = useState(() => draftsFor(catalog, overrides));
	const [errors, setErrors] = useState<Record<string, string>>({});
	const strategyOverrides = overrides[catalog.strategy] ?? {};
	const changedCount = changedCountOf(overrides, catalog.strategy);
	const columns = catalog.pipeline;
	const settingsByColumn = columnParameters(catalog);
	const unstaged = unstagedParameters(catalog);
	const callsByStage = new Map(
		callPlan.calls.map((call) => [call.stageId, call]),
	);

	const editDraft = (name: string, draft: FieldDraft) => {
		const nextDrafts = { ...drafts, [name]: draft };
		setDrafts(nextDrafts);
		const readings = readFields(catalog, nextDrafts);
		const nextErrors = fieldErrors(catalog, readings);
		setErrors(nextErrors);
		if (Object.keys(nextErrors).length) return;
		const changed = changedValues(catalog, readings);
		const otherStrategies = withoutStrategy(overrides, catalog.strategy);
		onOverridesChange(
			Object.keys(changed).length
				? { ...otherStrategies, [catalog.strategy]: changed }
				: otherStrategies,
		);
	};

	const restoreDefaults = () => {
		const remainingOverrides = withoutStrategy(overrides, catalog.strategy);
		onOverridesChange(remainingOverrides);
		setDrafts(draftsFor(catalog, remainingOverrides));
		setErrors({});
	};

	const renderSetting = (spec: ParameterSpec) => (
		<StrategyParameterSetting
			key={spec.name}
			strategy={catalog.strategy}
			spec={spec}
			draft={drafts[spec.name]}
			value={strategyOverrides[spec.name] ?? spec.default}
			error={errors[spec.name]}
			isChanged={strategyOverrides[spec.name] !== undefined}
			onDraftChange={(draft) => editDraft(spec.name, draft)}
			onRestore={() => editDraft(spec.name, defaultDraftOf(spec))}
		/>
	);

	return (
		<Section
			icon={SlidersIcon}
			title={catalog.label}
			titleId="architecture-detail-title"
			className="architecture-detail"
			aside={
				changedCount > 0 && (
					<div className="architecture-detail-aside">
						<span className="tag tag-changed">
							{changedCount} changed for new contenders
						</span>
						<Button type="button" variant="quiet" onClick={restoreDefaults}>
							<RotateCcwIcon size={14} aria-hidden="true" />
							Restore defaults
						</Button>
					</div>
				)
			}
		>
			<p className="architecture-detail-description">{catalog.description}</p>
			<div className="architecture-facts">
				<div className="architecture-calls">
					<span className="mc-sub">Model calls per question</span>
					<span className="mc-kpi" aria-live="polite">
						{callPlan.isUpperBound && (
							<span className="architecture-calls-bound">up to </span>
						)}
						{callPlan.total}
					</span>
					<span className="hint">
						{callPlan.isUpperBound
							? "At most. Fewer when the model answers before the cap."
							: "Every question, every run."}
					</span>
				</div>
				<div className="architecture-pipeline">
					<span className="mc-sub">Pipeline</span>
					<PipelineFlow catalog={catalog} callsByStage={callsByStage} />
				</div>
			</div>
			{!catalog.available && (
				<Alert announces={false}>
					<span>
						{catalog.unavailable_reason ??
							"Unavailable with the current infrastructure."}
					</span>
					<span>
						You can still tune it. Experiments leave it out until it is
						available.
					</span>
				</Alert>
			)}
			<TabsPrimitive.Root
				value={view}
				onValueChange={(value) => {
					if (isArchitectureView(value)) onViewChange(value);
				}}
				className="architecture-tabs"
			>
				<TabsPrimitive.List
					className="view-tabs view-tabs-line"
					aria-label={`${catalog.label} views`}
				>
					<TabsPrimitive.Trigger value="settings" className="view-tab">
						<SlidersIcon size={14} aria-hidden="true" />
						Settings
					</TabsPrimitive.Trigger>
					<TabsPrimitive.Trigger value="explain" className="view-tab">
						<PlayIcon size={14} aria-hidden="true" />
						How it works
					</TabsPrimitive.Trigger>
					<TabsPrimitive.Trigger value="tools" className="view-tab">
						<WrenchIcon size={14} aria-hidden="true" />
						Tools of the model
					</TabsPrimitive.Trigger>
				</TabsPrimitive.List>
				<TabsPrimitive.Content value="settings" className="architecture-tab">
					<ol className="stage-sections">
						{columns.map((column, columnIndex) => {
							const settings = settingsByColumn[columnIndex] ?? [];
							const calls = column.flatMap(
								(stage) => callsByStage.get(stage.id) ?? [],
							);
							return (
								<li
									key={column.map((stage) => stage.id).join("+")}
									className="stage-section"
								>
									<span className="stage-section-step" aria-hidden="true">
										{columnIndex + 1}
									</span>
									<div className="stage-section-body">
										<h3 className="stage-section-head">
											{column.map((stage) => (
												<span
													key={stage.id}
													className="stage-section-stage"
													data-kind={stage.kind}
												>
													<span className="stage-section-led" />
													{stage.label}
													<span className="stage-section-kind">
														{STAGE_KIND_LABELS[stage.kind]}
													</span>
												</span>
											))}
										</h3>
										{calls.map((call) => (
											<p key={call.stageId} className="stage-section-call">
												<span className="stage-section-badge">
													{call.badge}
												</span>
												{call.does}
											</p>
										))}
										{settings.length ? (
											<div className="setting-rows">
												{settings.map(renderSetting)}
											</div>
										) : (
											<p className="stage-section-empty">
												No settings. This stage runs the same way every time.
											</p>
										)}
									</div>
								</li>
							);
						})}
						{unstaged.length > 0 && (
							<li className="stage-section">
								<span className="stage-section-step" aria-hidden="true">
									+
								</span>
								<div className="stage-section-body">
									<h3 className="stage-section-head">Other settings</h3>
									<div className="setting-rows">
										{unstaged.map(renderSetting)}
									</div>
								</div>
							</li>
						)}
					</ol>
					<p className="hint">
						Saved in this browser as the starting values of every new experiment
						contender with this architecture. A contender can still change them,
						and saved experiments keep their own values. Model calls count
						language model calls; embedding the question for search is separate.
					</p>
				</TabsPrimitive.Content>
				<TabsPrimitive.Content value="explain" className="architecture-tab">
					<ArchitectureExplainer catalog={catalog} />
				</TabsPrimitive.Content>
				<TabsPrimitive.Content value="tools" className="architecture-tab">
					<AgentToolList catalogs={catalogs} selected={catalog} />
				</TabsPrimitive.Content>
			</TabsPrimitive.Root>
		</Section>
	);
}
