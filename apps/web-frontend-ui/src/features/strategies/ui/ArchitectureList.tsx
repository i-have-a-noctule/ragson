import { ChevronRight, List } from "lucide-react";

import { Section } from "@/shared/ui/Section";
import {
	callCountText,
	effectiveValuesOf,
	modelCallsOf,
} from "../model/model-calls";
import { changedCountOf } from "../model/parameter-overrides";
import { strategyInfo } from "../model/strategy-catalog";
import type {
	StrategyName,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from "../model/strategy-types";

interface ArchitectureListProps {
	catalogs: StrategyParameterCatalog[];
	overrides: StrategyParameterOverrides;
	selected: StrategyName;
	onSelect: (strategy: StrategyName) => void;
}

export function ArchitectureList({
	catalogs,
	overrides,
	selected,
	onSelect,
}: ArchitectureListProps) {
	return (
		<Section
			icon={List}
			title="Architectures"
			titleId="architecture-list-title"
			aside={<span className="mc-sub mc-mono">{catalogs.length}</span>}
			className="architecture-list"
		>
			<fieldset className="architecture-options">
				<legend className="sr-only">Architecture to open</legend>
				{catalogs.map((catalog) => {
					const info = strategyInfo(catalog.strategy);
					const plan = modelCallsOf(
						catalog.strategy,
						effectiveValuesOf(catalog, overrides),
					);
					const changedCount = changedCountOf(overrides, catalog.strategy);
					return (
						<label key={catalog.strategy} className="architecture-option">
							<input
								type="radio"
								name="architecture"
								value={catalog.strategy}
								checked={catalog.strategy === selected}
								onChange={() => onSelect(catalog.strategy)}
							/>
							<span className="architecture-option-radio" aria-hidden="true" />
							<span className="architecture-option-text">
								<span className="architecture-option-title">
									<span className="architecture-option-name">{info.label}</span>
									{changedCount > 0 && (
										<span className="tag tag-changed">
											{changedCount} changed
										</span>
									)}
									{!catalog.available && (
										<span className="tag tag-unavailable">Unavailable</span>
									)}
								</span>
								<span className="architecture-option-pipeline">
									{info.pipeline}
								</span>
							</span>
							<span className="architecture-option-calls">
								{callCountText(plan)}
							</span>
							<ChevronRight
								className="architecture-option-chevron"
								aria-hidden="true"
							/>
						</label>
					);
				})}
			</fieldset>
		</Section>
	);
}
