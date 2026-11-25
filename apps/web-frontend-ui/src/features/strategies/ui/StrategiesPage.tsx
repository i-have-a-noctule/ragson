import { Link, useNavigate } from "@tanstack/react-router";
import { Play, SlidersHorizontal } from "lucide-react";

import { messageOf } from "@/shared/api/api-error";
import { placeholderKeys } from "@/shared/lib/placeholder-keys";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Panel, PanelGrid } from "@/shared/ui/Panel";
import { effectiveValuesOf, modelCallsOf } from "../model/model-calls";
import { architecturePanelSpan } from "../model/pipeline-stages";
import type { StrategiesSearch } from "../model/strategies-search";
import { orderedCatalogs, STRATEGIES } from "../model/strategy-catalog";
import { ArchitecturePanels } from "./ArchitecturePanels";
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
				<PanelGrid>
					{placeholderKeys(STRATEGIES.length).map((placeholderKey, index) => (
						<span
							key={placeholderKey}
							className="skeleton skeleton-architecture"
							style={{ "--span": architecturePanelSpan(index) }}
							aria-hidden="true"
						/>
					))}
				</PanelGrid>
				<span className="skeleton skeleton-workbench" aria-hidden="true" />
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
			<ArchitecturePanels
				catalogs={catalogs}
				overrides={overrides}
				selected={selected.strategy}
				onSelect={(architecture) => updateSearch({ architecture })}
			/>
			<PanelGrid>
				<Panel
					icon={SlidersHorizontal}
					title="Settings and model calls"
					titleId="architecture-detail-title"
					className="architecture-detail"
				>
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
				</Panel>
			</PanelGrid>
		</>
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
				description="Model calls drive cost and latency. See how many each architecture makes per question, and tune every stage with the settings right under it."
				actions={
					<Button asChild variant="primary">
						<Link to="/experiments/new">
							<Play size={14} aria-hidden="true" />
							Run an experiment
						</Link>
					</Button>
				}
			/>
			<div className="architecture-map" aria-busy={catalogQuery.isPending}>
				<ArchitectureMap search={search} />
			</div>
		</div>
	);
}
