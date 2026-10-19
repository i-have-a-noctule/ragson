import { useSidebar } from '@/components/ui/sidebar';
import { scrollBehavior } from '@/lib/motion';
import type { StrategyParameterCatalog, StrategyParameterOverrides } from '@/lib/schemas';
import { strategyInfo } from '@/lib/strategies';
import { changedCountLabel, jumpToStrategy, orderedCatalogs } from './ParametersSection';

interface ParameterSettingsProps {
	catalogs: StrategyParameterCatalog[];
	overrides: StrategyParameterOverrides;
	onResetAll: () => void;
}

export function ParameterSettings({ catalogs, overrides, onResetAll }: ParameterSettingsProps) {
	const { isMobile, setOpenMobile } = useSidebar();
	const jumpTo = (strategy: StrategyParameterCatalog['strategy']) => {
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
					<span className="side-card-meta">{Object.keys(overrides).length} customized</span>
				</div>
				<p className="side-note">
					Every architecture runs with its own settings. Defaults follow published guidance; your changes are saved in
					this browser and apply to the next run.
				</p>
				<ul className="jump-list">
					{orderedCatalogs(catalogs).map((catalog) => (
						<li key={catalog.strategy}>
							<button
								type="button"
								className="jump-link"
								data-customized={Boolean(overrides[catalog.strategy])}
								onClick={() => jumpTo(catalog.strategy)}
							>
								{strategyInfo(catalog.strategy).label}
								<span className="jump-meta">{changedCountLabel(overrides, catalog.strategy)}</span>
							</button>
						</li>
					))}
				</ul>
				<button type="button" className="text-btn" disabled={Object.keys(overrides).length === 0} onClick={onResetAll}>
					Reset every architecture
				</button>
			</nav>
		</div>
	);
}
