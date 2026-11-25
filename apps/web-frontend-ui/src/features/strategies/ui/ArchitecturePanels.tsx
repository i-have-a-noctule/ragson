import { SlidersHorizontal } from "lucide-react";

import { Panel, PanelGrid } from "@/shared/ui/Panel";
import { effectiveValuesOf, modelCallsOf } from "../model/model-calls";
import { changedCountOf } from "../model/parameter-overrides";
import {
	architecturePanelSpan,
	pipelineSummaryOf,
	STRATEGY_PIPELINES,
} from "../model/pipeline-stages";
import { strategyInfo } from "../model/strategy-catalog";
import type {
	StrategyName,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from "../model/strategy-types";

interface ArchitecturePanelsProps {
	catalogs: StrategyParameterCatalog[];
	overrides: StrategyParameterOverrides;
	selected: StrategyName;
	onSelect: (strategy: StrategyName) => void;
}

function PipelineFlow({ strategy }: { strategy: StrategyName }) {
	const label = strategyInfo(strategy).label;
	return (
		<div
			className="pipeline-flow"
			role="img"
			aria-label={`${label} pipeline: ${pipelineSummaryOf(strategy)}`}
		>
			{STRATEGY_PIPELINES[strategy].map((column) => (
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
						</span>
					))}
				</span>
			))}
		</div>
	);
}

export function ArchitecturePanels({
	catalogs,
	overrides,
	selected,
	onSelect,
}: ArchitecturePanelsProps) {
	return (
		<PanelGrid>
			{catalogs.map((catalog, index) => {
				const plan = modelCallsOf(
					catalog.strategy,
					effectiveValuesOf(catalog, overrides),
				);
				const changedCount = changedCountOf(overrides, catalog.strategy);
				const label = strategyInfo(catalog.strategy).label;
				const titleId = `architecture-panel-${catalog.strategy}`;
				return (
					<Panel
						key={catalog.strategy}
						icon={SlidersHorizontal}
						title={label}
						titleId={titleId}
						span={architecturePanelSpan(index)}
						className="architecture-panel"
						aside={
							changedCount > 0 && (
								<span className="tag architecture-panel-changed">
									{changedCount} changed
								</span>
							)
						}
					>
						<PipelineFlow strategy={catalog.strategy} />
						<div className="architecture-panel-calls">
							<span className="mc-sub">Model calls per question</span>
							<span className="mc-kpi">
								{plan.isUpperBound && (
									<span className="architecture-panel-bound">up to </span>
								)}
								{plan.total}
							</span>
						</div>
						<span
							className="mc-sub architecture-panel-requirement"
							data-available={catalog.available}
						>
							{catalog.available
								? "Ready with the current infrastructure"
								: (catalog.unavailable_reason ??
									"Unavailable with the current infrastructure.")}
						</span>
						<button
							type="button"
							className="architecture-panel-select"
							aria-pressed={catalog.strategy === selected}
							aria-label={`Tune ${label}`}
							onClick={() => onSelect(catalog.strategy)}
						/>
					</Panel>
				);
			})}
		</PanelGrid>
	);
}
