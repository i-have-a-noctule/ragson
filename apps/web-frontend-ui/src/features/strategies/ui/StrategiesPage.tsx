import { useNavigate } from "@tanstack/react-router";

import { messageOf } from "@/shared/api/api-error";
import { placeholderKeys } from "@/shared/lib/placeholder-keys";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { effectiveValuesOf, modelCallsOf } from "../model/model-calls";
import type { StrategiesSearch } from "../model/strategies-search";
import { orderedCatalogs, STRATEGIES } from "../model/strategy-catalog";
import { ArchitectureStrip } from "./ArchitectureStrip";
import { ArchitectureWorkbench } from "./ArchitectureWorkbench";
import { ModelCallLedger } from "./ModelCallLedger";
import { useStrategyParameters } from "./useStrategyParameters";

function ArchitectureMap({ search }: { search: StrategiesSearch }) {
	const { catalogQuery, overrides, storeOverrides } = useStrategyParameters();
	const navigate = useNavigate();
	const updateSearch = (next: StrategiesSearch) =>
		void navigate({ to: "/strategies", search: { ...search, ...next } });

	if (catalogQuery.isPending) {
		return (
			<>
				<div className="architecture-strip" aria-hidden="true">
					{placeholderKeys(STRATEGIES.length).map((placeholderKey) => (
						<span
							key={placeholderKey}
							className="skeleton skeleton-architecture"
						/>
					))}
				</div>
				<span className="skeleton skeleton-workbench" />
			</>
		);
	}
	if (catalogQuery.isError) {
		return (
			<Alert>
				<span>
					{messageOf(catalogQuery.error, "Could not load the architectures.")}
				</span>
				<span>Runs use the backend defaults until the settings load.</span>
				<Button
					type="button"
					variant="quiet"
					onClick={() => void catalogQuery.refetch()}
				>
					Try again
				</Button>
			</Alert>
		);
	}
	const catalogs = orderedCatalogs(catalogQuery.data);
	const selected =
		catalogs.find((catalog) => catalog.strategy === search.architecture) ??
		catalogs[0];
	if (!selected) return null;
	const callPlan = modelCallsOf(
		selected.strategy,
		effectiveValuesOf(selected, overrides),
	);
	return (
		<>
			<ArchitectureStrip
				catalogs={catalogs}
				overrides={overrides}
				selected={selected.strategy}
				onSelect={(architecture) => updateSearch({ architecture })}
			/>
			<div className="architecture-layout">
				<ArchitectureWorkbench
					key={selected.strategy}
					catalog={selected}
					overrides={overrides}
					callPlan={callPlan}
					view={search.view ?? "calls"}
					onViewChange={(view) => updateSearch({ view })}
					onOverridesChange={storeOverrides}
				/>
				<ModelCallLedger plan={callPlan} />
			</div>
		</>
	);
}

export function StrategiesPage({ search }: { search: StrategiesSearch }) {
	const { catalogQuery } = useStrategyParameters();
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="architectures-title">
				<h1 className="display" id="architectures-title">
					Architectures
				</h1>
				<p className="subhead">
					Model calls drive cost and latency. See how many each architecture
					makes per question, and tune every stage with the settings right under
					it.
				</p>
			</section>
			<div className="architecture-map" aria-busy={catalogQuery.isPending}>
				<ArchitectureMap search={search} />
			</div>
		</div>
	);
}
