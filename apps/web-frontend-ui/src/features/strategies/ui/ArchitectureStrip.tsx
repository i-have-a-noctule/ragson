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

interface ArchitectureStripProps {
	catalogs: StrategyParameterCatalog[];
	overrides: StrategyParameterOverrides;
	selected: StrategyName;
	onSelect: (strategy: StrategyName) => void;
}

export function ArchitectureStrip({
	catalogs,
	overrides,
	selected,
	onSelect,
}: ArchitectureStripProps) {
	return (
		<ul className="architecture-strip" aria-label="Architectures">
			{catalogs.map((catalog) => {
				const plan = modelCallsOf(
					catalog.strategy,
					effectiveValuesOf(catalog, overrides),
				);
				const changedCount = changedCountOf(overrides, catalog.strategy);
				const callNumbers = Array.from(
					{ length: plan.total },
					(_, index) => index + 1,
				);
				return (
					<li key={catalog.strategy}>
						<button
							type="button"
							className="architecture-card"
							aria-pressed={catalog.strategy === selected}
							data-available={catalog.available}
							title={catalog.unavailable_reason ?? undefined}
							onClick={() => onSelect(catalog.strategy)}
						>
							<span className="architecture-card-head">
								<span className="architecture-card-name">
									{strategyInfo(catalog.strategy).label}
								</span>
								{changedCount > 0 && (
									<span className="tag architecture-card-changed">
										{changedCount} changed
									</span>
								)}
							</span>
							<span className="call-dots" aria-hidden="true">
								{callNumbers.map((callNumber) => (
									<span
										key={callNumber}
										className="call-dot"
										data-bound={plan.isUpperBound && callNumber === plan.total}
									/>
								))}
							</span>
							<span className="architecture-card-calls">
								{callCountText(plan)}
								{!catalog.available && " · unavailable"}
							</span>
						</button>
					</li>
				);
			})}
		</ul>
	);
}
