import { useNavigate } from "@tanstack/react-router";
import { BookOpen, SlidersHorizontal } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import type { ReactNode } from "react";

import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { effectiveValuesOf, modelCallsOf } from "../model/model-calls";
import {
	isStrategiesTab,
	type StrategiesSearch,
} from "../model/strategies-search";
import { ArchitectureDetail } from "./ArchitectureDetail";
import { ArchitectureList } from "./ArchitectureList";
import { useStrategyParameters } from "./useStrategyParameters";

function ArchitectureMap({ search }: { search: StrategiesSearch }) {
	const { catalogQuery, overrides, storeOverrides } = useStrategyParameters();
	const navigate = useNavigate();
	const updateSearch = (next: StrategiesSearch) =>
		void navigate({ to: "/strategies", search: { ...search, ...next } });

	if (catalogQuery.isPending) {
		return <Loader size="page" label="Loading architectures" />;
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
	const catalogs = catalogQuery.data;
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
					selected,
					effectiveValuesOf(selected, overrides),
				)}
				view={search.view ?? "settings"}
				onViewChange={(view) => updateSearch({ view })}
				onOverridesChange={storeOverrides}
			/>
		</div>
	);
}

interface StrategiesPageProps {
	search: StrategiesSearch;
	/** The Metrics tab; the route passes it in because `experiments` owns the metric copy. */
	metricLibrary: ReactNode;
}

export function StrategiesPage({ search, metricLibrary }: StrategiesPageProps) {
	const { catalogQuery } = useStrategyParameters();
	const navigate = useNavigate();
	return (
		<div className="workspace-section">
			<PageHeader
				icon={SlidersHorizontal}
				title="Architectures"
				titleId="architectures-title"
				description="Choose an architecture to see how it answers a question and tune each stage. The values you set here, saved in this browser, are the starting values of every new experiment contender. Metrics explains how an experiment scores the answers."
			/>
			<TabsPrimitive.Root
				value={search.tab ?? "architectures"}
				onValueChange={(tab) => {
					if (isStrategiesTab(tab))
						void navigate({ to: "/strategies", search: { ...search, tab } });
				}}
				className="strategies-tabs"
			>
				<TabsPrimitive.List
					className="view-tabs view-tabs-line"
					aria-label="Architectures views"
				>
					<TabsPrimitive.Trigger value="architectures" className="view-tab">
						<SlidersHorizontal size={14} aria-hidden="true" />
						Architectures
					</TabsPrimitive.Trigger>
					<TabsPrimitive.Trigger value="metrics" className="view-tab">
						<BookOpen size={14} aria-hidden="true" />
						Metrics
					</TabsPrimitive.Trigger>
				</TabsPrimitive.List>
				<TabsPrimitive.Content value="architectures">
					<div className="architecture-map" aria-busy={catalogQuery.isPending}>
						<ArchitectureMap search={search} />
					</div>
				</TabsPrimitive.Content>
				<TabsPrimitive.Content value="metrics">
					{metricLibrary}
				</TabsPrimitive.Content>
			</TabsPrimitive.Root>
		</div>
	);
}
