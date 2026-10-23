import { scrollBehavior } from "@/shared/lib/motion";
import { Button } from "@/shared/ui/button";
import { useSidebar } from "@/shared/ui/sidebar";
import { changedCountLabel } from "../model/parameter-overrides";
import { orderedCatalogs, strategyInfo } from "../model/strategy-catalog";
import type { StrategyName } from "../model/strategy-types";
import { jumpToStrategy } from "./parameter-anchors";
import { useStrategyParameters } from "./useStrategyParameters";

export function ParameterSettings() {
	const { catalogQuery, overrides, resetAll } = useStrategyParameters();
	const { isMobile, setOpenMobile } = useSidebar();
	const customizedCount = Object.keys(overrides).length;
	const jumpTo = (strategy: StrategyName) => {
		if (isMobile) setOpenMobile(false);
		jumpToStrategy(strategy, scrollBehavior());
	};
	return (
		<div className="side-group">
			<nav className="side-card" aria-labelledby="parameter-jump-title">
				<div className="side-card-head">
					<h2 className="side-card-title" id="parameter-jump-title">
						Architectures
					</h2>
					<span className="side-card-meta">{customizedCount} customized</span>
				</div>
				<p className="side-note">
					Every architecture runs with its own settings. Defaults follow
					published guidance; your changes are saved in this browser and apply
					to the next run.
				</p>
				<ul className="jump-list">
					{orderedCatalogs(catalogQuery.data ?? []).map((catalog) => (
						<li key={catalog.strategy}>
							<button
								type="button"
								className="jump-link"
								data-customized={Boolean(overrides[catalog.strategy])}
								onClick={() => jumpTo(catalog.strategy)}
							>
								{strategyInfo(catalog.strategy).label}
								<span className="jump-meta">
									{changedCountLabel(overrides, catalog.strategy)}
								</span>
							</button>
						</li>
					))}
				</ul>
				<Button
					type="button"
					variant="text"
					disabled={customizedCount === 0}
					onClick={resetAll}
				>
					Reset every architecture
				</Button>
			</nav>
		</div>
	);
}
