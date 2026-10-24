import { useRef, useState } from "react";

import { Button } from "@/shared/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import {
	changedValues,
	draftsFor,
	type FieldDraft,
	fieldErrors,
	readFields,
} from "../model/parameter-fields";
import { changedCountOf, withoutStrategy } from "../model/parameter-overrides";
import { summaryOf } from "../model/parameter-summary";
import { stageParameters } from "../model/pipeline-stages";
import { strategyInfo } from "../model/strategy-catalog";
import type {
	ParameterSpec,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from "../model/strategy-types";
import { ParameterInspector } from "./ParameterInspector";
import { ParameterRow } from "./ParameterRow";
import { PipelineDiagram } from "./PipelineDiagram";

interface ArchitectureRowProps {
	catalog: StrategyParameterCatalog;
	overrides: StrategyParameterOverrides;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	onOverridesChange: (overrides: StrategyParameterOverrides) => void;
}

const defaultDraftOf = (spec: ParameterSpec): FieldDraft =>
	typeof spec.default === "boolean" ? spec.default : String(spec.default);

export function ArchitectureRow({
	catalog,
	overrides,
	isOpen,
	onOpenChange,
	onOverridesChange,
}: ArchitectureRowProps) {
	const strategy = strategyInfo(catalog.strategy);
	const [drafts, setDrafts] = useState(() => draftsFor(catalog, overrides));
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [selectedStage, setSelectedStage] = useState<string | null>(null);
	const [selectedParameterName, setSelectedParameterName] = useState<
		string | null
	>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const strategyOverrides = overrides[catalog.strategy] ?? {};
	const changedCount = changedCountOf(overrides, catalog.strategy);
	const visibleParameters = stageParameters(catalog, selectedStage);
	const inspected =
		visibleParameters.find((spec) => spec.name === selectedParameterName) ??
		visibleParameters[0];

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
		trigger.current?.focus();
	};

	const selectStage = (stageId: string | null) => {
		setSelectedStage(stageId);
		const [firstInStage] = stageParameters(catalog, stageId);
		if (stageId && firstInStage) setSelectedParameterName(firstInStage.name);
	};

	return (
		<Collapsible
			className="architecture-row"
			open={isOpen}
			onOpenChange={onOpenChange}
		>
			<CollapsibleTrigger ref={trigger}>
				<span className="architecture-row-name">{strategy.label}</span>
				<span className="architecture-row-summary">
					{summaryOf(catalog, overrides).map((item) => (
						<span key={item.parameterName} data-modified={item.isModified}>
							{item.text}
						</span>
					))}
				</span>
				{changedCount > 0 && (
					<span className="tag architecture-row-status">
						{changedCount} changed
					</span>
				)}
			</CollapsibleTrigger>
			<CollapsibleContent className="architecture-row-body">
				<div className="architecture-row-intro">
					<p className="architecture-row-description">{strategy.description}</p>
					<Button
						type="button"
						variant="quiet"
						disabled={changedCount === 0}
						onClick={reset}
					>
						Reset to defaults
					</Button>
				</div>
				<PipelineDiagram
					catalog={catalog}
					selectedStage={selectedStage}
					onSelectStage={selectStage}
				/>
				<div className="architecture-row-filter">
					<p className="hint">
						{selectedStage
							? `Showing ${visibleParameters.length} of ${catalog.parameters.length} settings.`
							: "Select a stage to see only its settings."}
					</p>
					{selectedStage && (
						<Button
							type="button"
							variant="text"
							onClick={() => selectStage(null)}
						>
							Show every setting
						</Button>
					)}
				</div>
				<div className="architecture-workbench">
					<ul
						className="setting-list"
						aria-label={`${strategy.label} settings`}
					>
						{visibleParameters.map((spec) => (
							<ParameterRow
								key={spec.name}
								strategy={catalog.strategy}
								spec={spec}
								draft={drafts[spec.name]}
								value={strategyOverrides[spec.name] ?? spec.default}
								error={errors[spec.name]}
								isModified={strategyOverrides[spec.name] !== undefined}
								isSelected={spec.name === inspected?.name}
								onDraftChange={(draft) => editDraft(spec.name, draft)}
								onSelect={() => setSelectedParameterName(spec.name)}
							/>
						))}
					</ul>
					{inspected && (
						<ParameterInspector
							strategy={catalog.strategy}
							spec={inspected}
							value={strategyOverrides[inspected.name] ?? inspected.default}
							isModified={strategyOverrides[inspected.name] !== undefined}
							onRestore={() =>
								editDraft(inspected.name, defaultDraftOf(inspected))
							}
						/>
					)}
				</div>
			</CollapsibleContent>
		</Collapsible>
	);
}
