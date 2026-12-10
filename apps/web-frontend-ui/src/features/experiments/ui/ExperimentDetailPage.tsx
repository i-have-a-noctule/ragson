import { FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
import { BackLink } from "@/shared/ui/BackLink";
import { PageHeader } from "@/shared/ui/PageHeader";
import type { ExperimentDetailSearch } from "../model/experiment-detail-search";
import type { NewExperimentSearch } from "../model/new-experiment-search";
import { ExperimentComparisonView } from "./ExperimentComparisonView";
import { ExperimentDetail } from "./ExperimentDetail";
import { ExperimentForm } from "./ExperimentForm";

function ExperimentPage({
	back,
	children,
}: {
	back: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className="workspace-section">
			<div className="history-detail">
				{back}
				{children}
			</div>
		</div>
	);
}

export function NewExperimentPage({ search }: { search: NewExperimentSearch }) {
	return (
		<ExperimentPage back={<BackLink to="/experiments" label="Experiments" />}>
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

/** Back returns where the screen was opened: the comparison to its experiment, then the test set or the list. */
function DetailBackLink({ experimentId, search }: ExperimentDetailPageProps) {
	if (search.compare)
		return (
			<BackLink
				to="/experiments/$experimentId"
				params={{ experimentId }}
				search={{
					fromTestset: search.fromTestset,
					knowledgeBase: search.knowledgeBase,
				}}
				label="Experiment"
			/>
		);
	if (search.fromTestset)
		return (
			<BackLink
				to="/testsets/$testsetId"
				params={{ testsetId: search.fromTestset }}
				search={{ tab: "experiments" }}
				label="Test set"
			/>
		);
	return (
		<BackLink
			to="/experiments"
			search={{ knowledgeBase: search.knowledgeBase }}
			label="Experiments"
		/>
	);
}

export function ExperimentDetailPage({
	experimentId,
	search,
}: ExperimentDetailPageProps) {
	return (
		<ExperimentPage
			back={<DetailBackLink experimentId={experimentId} search={search} />}
		>
			{search.compare ? (
				<ExperimentComparisonView
					experimentId={experimentId}
					baselineExperimentId={search.compare}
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
