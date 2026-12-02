import { useNavigate } from "@tanstack/react-router";
import { SlidersHorizontal } from "lucide-react";

import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import { effectiveValuesOf, modelCallsOf } from "../model/model-calls";
import type { StrategiesSearch } from "../model/strategies-search";
import { orderedCatalogs } from "../model/strategy-catalog";
import { ArchitectureDetail } from "./ArchitectureDetail";
import { ArchitectureList } from "./ArchitectureList";
import { useStrategyParameters } from "./useStrategyParameters";

function ArchitectureMap({ search }: { search: StrategiesSearch }) {
	const { catalogQuery, overrides, storeOverrides } = useStrategyParameters();
	const navigate = useNavigate();
	const updateSearch = (next: StrategiesSearch) =>
		void navigate({ to: "/strategies", search: { ...search, ...next } });

	if (catalogQuery.isPending) {
		return (
			<div className="architecture-split">
				<span className="skeleton skeleton-architecture-list" />
				<span className="skeleton skeleton-workbench" />
			</div>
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
	return (
		<div className="architecture-split">
			<ArchitectureList
				catalogs={catalogs}
				overrides={overrides}
				selected={selected.strategy}
				onSelect={(architecture) => updateSearch({ architecture })}
			/>
			<ArchitectureDetail
				key={selected.strategy}
				catalog={selected}
				overrides={overrides}
				callPlan={modelCallsOf(
					selected.strategy,
					effectiveValuesOf(selected, overrides),
				)}
				view={search.view ?? "settings"}
				onViewChange={(view) => updateSearch({ view })}
				onOverridesChange={storeOverrides}
			/>
		</div>
	);
}

export function StrategiesPage({ search }: { search: StrategiesSearch }) {
	const { catalogQuery } = useStrategyParameters();
	return (
		<div className="workspace-section">
			<PageHeader
				icon={SlidersHorizontal}
				title="Architectures"
				titleId="architectures-title"
				description="Choose an architecture to see how it answers a question and tune each stage. Model calls drive cost and latency. Experiments use the settings saved here."
			/>
			<div className="architecture-map" aria-busy={catalogQuery.isPending}>
				<ArchitectureMap search={search} />
			</div>
		</div>
	);
}
