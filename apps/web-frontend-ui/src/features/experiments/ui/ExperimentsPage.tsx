import { Link } from "@tanstack/react-router";
import { FlaskConical, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import { PanelGrid } from "@/shared/ui/Panel";
import { useExperiments } from "../api/experiment-queries";
import { ExperimentList } from "./ExperimentList";
import { ExperimentOverviewPanels } from "./ExperimentOverviewPanels";
import { ExperimentStatTiles } from "./ExperimentStatTiles";

export function ExperimentsPage() {
	const experiments = useExperiments();
	return (
		<div className="workspace-section">
			<PageHeader
				icon={FlaskConical}
				title="Experiments"
				titleId="experiments-title"
				description="Run a dataset over one knowledge base with several architectures and compare the scores. Parameters come from Settings."
				actions={
					<>
						<Button
							type="button"
							variant="quiet"
							onClick={() => void experiments.refetch()}
						>
							<RefreshCw size={14} aria-hidden="true" />
							Refresh
						</Button>
						<Button asChild variant="primary">
							<Link to="/experiments/new">
								<Plus size={14} aria-hidden="true" />
								New experiment
							</Link>
						</Button>
					</>
				}
			/>
			<PanelGrid>
				<ExperimentStatTiles />
				<ExperimentOverviewPanels />
				<ExperimentList />
			</PanelGrid>
		</div>
	);
}
