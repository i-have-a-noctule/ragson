import { useNavigate } from "@tanstack/react-router";

import { messageOf } from "@/shared/api/api-error";
import { placeholderKeys } from "@/shared/lib/placeholder-keys";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import type { StrategiesSearch } from "../model/strategies-search";
import { orderedCatalogs, STRATEGIES } from "../model/strategy-catalog";
import { ArchitectureRow } from "./ArchitectureRow";
import { useStrategyParameters } from "./useStrategyParameters";

interface ArchitectureListProps {
	openArchitecture: StrategiesSearch["architecture"];
	onOpenArchitectureChange: (
		architecture: StrategiesSearch["architecture"],
	) => void;
}

function ArchitectureList({
	openArchitecture,
	onOpenArchitectureChange,
}: ArchitectureListProps) {
	const { catalogQuery, overrides, resetGeneration, storeOverrides } =
		useStrategyParameters();
	if (catalogQuery.isPending) {
		return placeholderKeys(STRATEGIES.length).map((placeholderKey) => (
			<span key={placeholderKey} className="skeleton skeleton-architecture" />
		));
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
	return orderedCatalogs(catalogQuery.data).map((catalog) => (
		<ArchitectureRow
			key={`${catalog.strategy}-${resetGeneration}`}
			catalog={catalog}
			overrides={overrides}
			isOpen={openArchitecture === catalog.strategy}
			onOpenChange={(isOpen) =>
				onOpenArchitectureChange(isOpen ? catalog.strategy : undefined)
			}
			onOverridesChange={storeOverrides}
		/>
	));
}

export function StrategiesPage({ search }: { search: StrategiesSearch }) {
	const { catalogQuery } = useStrategyParameters();
	const navigate = useNavigate();
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="architectures-title">
				<h1 className="display" id="architectures-title">
					Architectures
				</h1>
				<p className="subhead">
					Each architecture runs with its own settings. Open one to tune it
					stage by stage; every default comes with the guidance it is based on.
				</p>
			</section>
			<div className="architecture-list" aria-busy={catalogQuery.isPending}>
				<ArchitectureList
					openArchitecture={search.architecture}
					onOpenArchitectureChange={(architecture) =>
						void navigate({ to: "/strategies", search: { architecture } })
					}
				/>
			</div>
		</div>
	);
}
