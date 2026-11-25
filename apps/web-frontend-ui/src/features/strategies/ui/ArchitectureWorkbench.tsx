import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";

import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import type { ModelCallPlan } from "../model/model-calls";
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
	STAGE_KIND_LABELS,
	STRATEGY_PIPELINES,
	unstagedParameters,
} from "../model/pipeline-stages";
import type { ArchitectureView } from "../model/strategies-search";
import { strategyInfo } from "../model/strategy-catalog";
import type {
	ParameterSpec,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from "../model/strategy-types";
import { ArchitectureExplainer } from "./ArchitectureExplainer";
import { StrategyParameterSetting } from "./StrategyParameterSetting";

interface ArchitectureWorkbenchProps {
	catalog: StrategyParameterCatalog;
	overrides: StrategyParameterOverrides;
	callPlan: ModelCallPlan;
	view: ArchitectureView;
	onViewChange: (view: ArchitectureView) => void;
	onOverridesChange: (overrides: StrategyParameterOverrides) => void;
}

const VIEWS: { id: ArchitectureView; label: string }[] = [
	{ id: "flow", label: "Data flow" },
	{ id: "calls", label: "Model calls" },
	{ id: "explain", label: "How it works" },
];

const defaultDraftOf = (spec: ParameterSpec): FieldDraft =>
	typeof spec.default === "boolean" ? spec.default : String(spec.default);

const settingCountLabel = (count: number) =>
	count === 1 ? "1 setting" : `${count} settings`;

export function ArchitectureWorkbench({
	catalog,
	overrides,
	callPlan,
	view,
	onViewChange,
	onOverridesChange,
}: ArchitectureWorkbenchProps) {
	const strategy = strategyInfo(catalog.strategy);
	const [drafts, setDrafts] = useState(() => draftsFor(catalog, overrides));
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [focusedStageId, setFocusedStageId] = useState<string | null>(null);
	const strategyOverrides = overrides[catalog.strategy] ?? {};
	const changedCount = changedCountOf(overrides, catalog.strategy);
	const columns = STRATEGY_PIPELINES[catalog.strategy];
	const settingsByColumn = columnParameters(catalog);
	const unstaged = unstagedParameters(catalog);
	const badges = new Map(callPlan.calls.map((call) => [call.stageId, call]));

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

	const reset = () => {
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
		<section
			className="architecture-workbench"
			aria-labelledby="architecture-workbench-title"
		>
			<div className="architecture-workbench-head">
				<div className="architecture-workbench-intro">
					<h2 className="block-title" id="architecture-workbench-title">
						<SlidersHorizontal className="title-icon" aria-hidden="true" />
						{strategy.label}
					</h2>
					<p className="architecture-workbench-description">
						{strategy.description}
					</p>
				</div>
				<div className="architecture-workbench-actions">
					<div className="segmented" role="radiogroup" aria-label="View">
						{VIEWS.map((option) => (
							<label key={option.id}>
								<input
									type="radio"
									name="architecture_view"
									value={option.id}
									checked={view === option.id}
									onChange={() => onViewChange(option.id)}
								/>
								{option.label}
							</label>
						))}
					</div>
					<Button
						type="button"
						variant="quiet"
						disabled={changedCount === 0}
						onClick={reset}
					>
						Reset to defaults
					</Button>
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
			{view === "explain" && (
				<ArchitectureExplainer strategy={catalog.strategy} />
			)}
			<div
				hidden={view === "explain"}
				className="stage-grid scroll-visible"
				style={{ "--stage-columns": columns.length }}
			>
				{columns.map((column, columnIndex) => {
					const settings = settingsByColumn[columnIndex] ?? [];
					const isFocused = column.some((stage) => stage.id === focusedStageId);
					const hasNext = columnIndex < columns.length - 1;
					return (
						<div
							key={column.map((stage) => stage.id).join("+")}
							className="stage-column"
							data-dimmed={focusedStageId !== null && !isFocused}
						>
							{column.map((stage) => {
								const call = badges.get(stage.id);
								return (
									<button
										key={stage.id}
										type="button"
										className="stage-head"
										data-kind={stage.kind}
										data-view={view}
										data-calls-model={Boolean(call)}
										data-joins-next={hasNext}
										aria-pressed={stage.id === focusedStageId}
										onClick={() =>
											setFocusedStageId(
												stage.id === focusedStageId ? null : stage.id,
											)
										}
									>
										{view === "calls" && call && (
											<span className="stage-head-badge">{call.badge}</span>
										)}
										<span className="stage-head-kind">
											<span className="stage-led" aria-hidden="true" />
											{STAGE_KIND_LABELS[stage.kind]}
										</span>
										<span className="stage-head-label">{stage.label}</span>
									</button>
								);
							})}
							<span className="eyebrow stage-column-count">
								{settingCountLabel(settings.length)}
							</span>
							{settings.length ? (
								settings.map(renderSetting)
							) : (
								<p className="stage-column-empty">
									No settings. This stage runs the same way every time.
								</p>
							)}
						</div>
					);
				})}
			</div>
			{unstaged.length > 0 && (
				<div className="stage-extra" hidden={view === "explain"}>
					<span className="eyebrow">Other settings</span>
					<div className="stage-extra-grid">{unstaged.map(renderSetting)}</div>
				</div>
			)}
			<p className="hint" hidden={view === "explain"}>
				Click a stage to focus its column. Changes save in this browser and
				apply to your next run.
			</p>
		</section>
	);
}
