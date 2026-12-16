import type { ReactNode } from "react";
import type { PipelineStage } from "@/features/strategies";

interface PipelineColumn {
	key: string;
	stages: readonly PipelineStage[];
}

interface PipelineStagesProps<Column extends PipelineColumn> {
	legend: string;
	title: string;
	/** An action at the right of the title, such as the switch of every advanced fold. */
	action?: ReactNode;
	columns: readonly Column[];
	renderColumn: (column: Column) => ReactNode;
}

/** The pipeline of one contender, column by column: the stage nodes, then what each column holds. */
export function PipelineStages<Column extends PipelineColumn>({
	legend,
	title,
	action,
	columns,
	renderColumn,
}: PipelineStagesProps<Column>) {
	return (
		<fieldset className="contender-pipeline">
			<legend className="sr-only">{legend}</legend>
			<div className="contender-pipeline-head">
				<span className="contender-pipeline-title">{title}</span>
				{action}
			</div>
			<div className="contender-stages scroll-visible">
				{columns.map((column) => (
					<div key={column.key} className="contender-stage">
						<span className="contender-stage-nodes">
							{column.stages.map((pipelineStage) => (
								<span
									key={pipelineStage.id}
									className="pipeline-flow-node"
									data-kind={pipelineStage.kind}
								>
									{pipelineStage.label}
								</span>
							))}
						</span>
						{renderColumn(column)}
					</div>
				))}
			</div>
		</fieldset>
	);
}
