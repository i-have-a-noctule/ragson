import type { ReactNode } from "react";
import { BackLink } from "@/shared/ui/BackLink";
import type { NewExperimentSearch } from "../model/new-experiment-search";
import { ExperimentComparisonView } from "./ExperimentComparisonView";
import { ExperimentDetail } from "./ExperimentDetail";
import { ExperimentForm } from "./ExperimentForm";

function ExperimentPage({ children }: { children: ReactNode }) {
	return (
		<div className="workspace-section">
			<div className="history-detail">
				<BackLink to="/experiments" label="Experiments" />
				{children}
			</div>
		</div>
	);
}

export function NewExperimentPage({ search }: { search: NewExperimentSearch }) {
	return (
		<ExperimentPage>
			<ExperimentForm prefill={search} />
		</ExperimentPage>
	);
}

interface ExperimentDetailPageProps {
	experimentId: string;
	baselineExperimentId?: string;
}

export function ExperimentDetailPage({
	experimentId,
	baselineExperimentId,
}: ExperimentDetailPageProps) {
	return (
		<ExperimentPage>
			{baselineExperimentId ? (
				<ExperimentComparisonView
					experimentId={experimentId}
					baselineExperimentId={baselineExperimentId}
				/>
			) : (
				<ExperimentDetail key={experimentId} experimentId={experimentId} />
			)}
		</ExperimentPage>
	);
}
