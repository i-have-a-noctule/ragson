import { FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
import { BackLink } from "@/shared/ui/BackLink";
import { PageHeader } from "@/shared/ui/PageHeader";
import type { ExperimentDetailSearch } from "../model/experiment-detail-search";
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
			<PageHeader
				icon={FlaskConical}
				title="New experiment"
				titleId="new-experiment-title"
				description="Run architectures on the questions of one test set and compare their scores."
			/>
			<ExperimentForm prefill={search} />
		</ExperimentPage>
	);
}

interface ExperimentDetailPageProps {
	experimentId: string;
	search: ExperimentDetailSearch;
}

export function ExperimentDetailPage({
	experimentId,
	search,
}: ExperimentDetailPageProps) {
	const baselineExperimentId = search.baseline;
	return (
		<ExperimentPage>
			{baselineExperimentId ? (
				<ExperimentComparisonView
					experimentId={experimentId}
					baselineExperimentId={baselineExperimentId}
				/>
			) : (
				<ExperimentDetail
					key={experimentId}
					experimentId={experimentId}
					search={search}
				/>
			)}
		</ExperimentPage>
	);
}
