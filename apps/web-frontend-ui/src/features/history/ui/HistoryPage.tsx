import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";

import { ExperimentList, useExperiments } from "@/features/experiments";
import { Button } from "@/shared/ui/button";

export function HistoryPage() {
	const experiments = useExperiments();
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="history-title">
				<h1 className="display" id="history-title">
					Runs
				</h1>
				<p className="subhead">
					Every experiment run on this platform, newest first, saved in the
					active app database. Open one to read its scorecards and every
					question again.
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
