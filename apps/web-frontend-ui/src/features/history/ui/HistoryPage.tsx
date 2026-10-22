import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";

import { ExperimentList, useExperiments } from "@/features/experiments";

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
				<Link className="btn btn-primary" to="/experiments/new">
					<Plus size={14} aria-hidden="true" />
					New experiment
				</Link>
				<button
					type="button"
					className="btn btn-quiet"
					onClick={() => void experiments.refetch()}
				>
					Refresh
				</button>
			</div>
			<ExperimentList />
		</div>
	);
}
