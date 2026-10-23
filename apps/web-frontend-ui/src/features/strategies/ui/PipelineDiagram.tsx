import { Fragment } from "react";

import { STRATEGY_PIPELINES, settingCountOf } from "../model/pipeline-stages";
import { strategyInfo } from "../model/strategy-catalog";
import type { StrategyParameterCatalog } from "../model/strategy-types";

interface PipelineDiagramProps {
	catalog: StrategyParameterCatalog;
	selectedStage: string | null;
	onSelectStage: (stageId: string | null) => void;
}

const settingCountLabel = (count: number) =>
	count === 1 ? "1 setting" : `${count} settings`;

export function PipelineDiagram({
	catalog,
	selectedStage,
	onSelectStage,
}: PipelineDiagramProps) {
	const columns = STRATEGY_PIPELINES[catalog.strategy];
	return (
		<fieldset
			className="pipeline-diagram scroll-visible"
			aria-label={`${strategyInfo(catalog.strategy).label} pipeline stages`}
		>
			{columns.map((column, columnIndex) => (
				<Fragment key={column.map((stage) => stage.id).join("+")}>
					{columnIndex > 0 && (
						<span className="pipeline-diagram-arrow" aria-hidden="true" />
					)}
					<div className="pipeline-diagram-column">
						{column.map((stage) => {
							const settingCount = settingCountOf(catalog, stage);
							if (settingCount === 0) {
								return (
									<span
										key={stage.id}
										className="pipeline-node"
										data-fixed="true"
									>
										<span className="pipeline-node-label">{stage.label}</span>
										<span className="pipeline-node-meta">No settings</span>
									</span>
								);
							}
							const isSelected = selectedStage === stage.id;
							return (
								<button
									key={stage.id}
									type="button"
									className="pipeline-node"
									aria-pressed={isSelected}
									onClick={() => onSelectStage(isSelected ? null : stage.id)}
								>
									<span className="pipeline-node-label">{stage.label}</span>
									<span className="pipeline-node-meta">
										{settingCountLabel(settingCount)}
									</span>
								</button>
							);
						})}
					</div>
				</Fragment>
			))}
		</fieldset>
	);
}
