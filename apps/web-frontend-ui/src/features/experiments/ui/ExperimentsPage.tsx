import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, FlaskConical, Plus, RefreshCw } from "lucide-react";
import { useKnowledgeBases } from "@/features/knowledge-bases";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import { PanelGrid } from "@/shared/ui/Panel";
import { useExperiments } from "../api/experiment-queries";
import type { ExperimentsSearch } from "../model/experiment-filters";
import { ExperimentList } from "./ExperimentList";
import { ExperimentOverviewPanels } from "./ExperimentOverviewPanels";
import { ExperimentStatTiles } from "./ExperimentStatTiles";

function NewExperimentAction() {
	const knowledgeBases = useKnowledgeBases();
	const hasNoIndex =
		knowledgeBases.isSuccess &&
		!knowledgeBases.data.some((knowledgeBase) => knowledgeBase.ingested);
	if (hasNoIndex) {
		return (
			<span className="new-experiment-gate">
				<Button type="button" variant="primary" disabled>
					<Plus size={14} aria-hidden="true" />
					New experiment
				</Button>
				<span className="hint">
					Needs a knowledge base with an index.{" "}
					<Link to="/knowledge-bases">
						Open Knowledge bases
						<ArrowRight size={12} aria-hidden="true" />
					</Link>
				</span>
			</span>
		);
	}
	return (
		<Button asChild variant="primary">
			<Link to="/experiments/new">
				<Plus size={14} aria-hidden="true" />
				New experiment
			</Link>
		</Button>
	);
}

export function ExperimentsPage({ search }: { search: ExperimentsSearch }) {
	const experiments = useExperiments();
	const navigate = useNavigate();
	return (
		<div className="workspace-section">
			<PageHeader
				icon={FlaskConical}
				title="Experiments"
				titleId="experiments-title"
				description="Run a testset over one knowledge base with several architectures and compare the scores. Architecture parameters come from the Architectures screen."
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
						<NewExperimentAction />
					</>
				}
			/>
			<PanelGrid>
				<ExperimentStatTiles />
				<ExperimentOverviewPanels />
				<ExperimentList
					knowledgeBaseId={search.knowledgeBase}
					onKnowledgeBaseChange={(knowledgeBase) =>
						void navigate({ to: "/experiments", search: { knowledgeBase } })
					}
				/>
			</PanelGrid>
		</div>
	);
}
