import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { useExperiments } from "../api/experiment-queries";
import { ExperimentList } from "./ExperimentList";

export function ExperimentsPage() {
	const experiments = useExperiments();
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="experiments-title">
				<h1 className="display" id="experiments-title">
					Experiments
				</h1>
				<p className="subhead">
					Run a dataset over one knowledge base with several architectures and
					compare the scores. Parameters come from Settings.
				</p>
			</section>
			<div className="history-toolbar">
				<Button asChild variant="primary">
					<Link to="/experiments/new">
						<Plus size={14} aria-hidden="true" />
						New experiment
					</Link>
				</Button>
				<Button
					type="button"
					variant="quiet"
					onClick={() => void experiments.refetch()}
				>
					Refresh
				</Button>
			</div>
			<ExperimentList />
		</div>
	);
}
