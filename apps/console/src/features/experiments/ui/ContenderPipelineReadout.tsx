import type { StrategyParameterCatalog } from "@/features/strategies";
import { ChevronDownIcon, ChevronUpIcon, FlagIcon } from "@/shared/ui/icons";
import { contenderReadout } from "../model/contender-readout";
import type { SetupGroup } from "../model/contender-setup";
import type { Contender } from "../model/experiment-types";
import { PipelineStages } from "./PipelineStages";

interface ContenderPipelineReadoutProps {
	contender: Contender;
	position: number;
	name: string;
	architecture: string;
	catalog: StrategyParameterCatalog | undefined;
	groups: readonly SetupGroup[];
	isBaseline: boolean;
	changedCount: number;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}

/** One saved contender as one line, like New experiment; the open line shows its pipeline as it ran. */
export function ContenderPipelineReadout({
	contender,
	position,
	name,
	architecture,
	catalog,
	groups,
	isBaseline,
	changedCount,
	isOpen,
	onOpenChange,
}: ContenderPipelineReadoutProps) {
	const pipelineId = `${contender.contender_id}-readout`;
	const columns = catalog
		? contenderReadout(contender, catalog, groups, position)
		: [];
	return (
		<li className="contender-row" data-expanded={isOpen || undefined}>
			<div className="contender-head">
				<button
					type="button"
					className="contender-toggle"
					aria-expanded={isOpen}
					aria-controls={pipelineId}
					onClick={() => onOpenChange(!isOpen)}
				>
					{isOpen ? (
						<ChevronUpIcon size={16} aria-hidden="true" />
					) : (
						<ChevronDownIcon size={16} aria-hidden="true" />
					)}
					<span className="contender-name">{name}</span>
				</button>
				{isBaseline && (
					<span className="tag">
						<FlagIcon size={12} aria-hidden="true" />
						Baseline
					</span>
				)}
				{changedCount > 0 && (
					<span className="tag tag-changed">{changedCount} changed</span>
				)}
			</div>
			{isOpen && columns.length > 0 && (
				<div id={pipelineId}>
					<PipelineStages
						legend={`${architecture} pipeline`}
						title={`Pipeline · ${architecture} · ${columns.length} stages`}
						columns={columns}
						renderColumn={(column) =>
							column.settings.length === 0 ? (
								<span className="contender-stage-empty">No settings</span>
							) : (
								<dl className="contender-readout">
									{column.settings.map((setting) => (
										<div
											key={setting.key}
											className="contender-readout-row"
											data-changed={setting.isChanged || undefined}
										>
											<dt>{setting.label}</dt>
											<dd>{setting.text}</dd>
										</div>
									))}
								</dl>
							)
						}
					/>
				</div>
			)}
		</li>
	);
}
