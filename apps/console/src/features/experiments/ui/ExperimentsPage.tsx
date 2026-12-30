import { Link, useNavigate } from "@tanstack/react-router";
import { useKnowledgeBases } from "@/features/knowledge-bases";
import { Button } from "@/shared/ui/button";
import { ArrowRightIcon, FlaskIcon, PlusIcon } from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/PageHeader";
import { PanelGrid } from "@/shared/ui/Panel";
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
					<PlusIcon size={14} aria-hidden="true" />
					New experiment
				</Button>
				<span className="hint">
					Needs a knowledge base with an index.{" "}
					<Link to="/knowledge-bases">
						Open Knowledge bases
						<ArrowRightIcon size={12} aria-hidden="true" />
					</Link>
				</span>
			</span>
		);
	}
	return (
		<Button asChild variant="primary">
			<Link to="/experiments/new">
				<PlusIcon size={14} aria-hidden="true" />
				New experiment
			</Link>
		</Button>
	);
}

export function ExperimentsPage({ search }: { search: ExperimentsSearch }) {
	const navigate = useNavigate();
	return (
		<div className="workspace-section">
			<PageHeader
				icon={FlaskIcon}
				title="Experiments"
				titleId="experiments-title"
				description="Run several configurations on one test set and compare their answers, speed and cost. Each contender sets its own architecture, index and settings."
				actions={<NewExperimentAction />}
			/>
			<ExperimentStatTiles />
			<PanelGrid>
				<ExperimentOverviewPanels />
				<ExperimentList
					knowledgeBaseId={search.knowledgeBase}
					onKnowledgeBaseChange={(knowledgeBase) =>
						void navigate({
							to: "/experiments",
							search: { knowledgeBase },
							resetScroll: false,
						})
					}
				/>
			</PanelGrid>
		</div>
	);
}
