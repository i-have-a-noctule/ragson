import { Link } from "@tanstack/react-router";
import { Button } from "@/shared/ui/button";
import { PlusIcon, ScaleIcon } from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/PageHeader";
import { EvaluatorsTab } from "./EvaluatorsTab";

/** Level 1: everything that scores an answer. */
export function EvalsPage() {
	return (
		<div className="workspace-section">
			<PageHeader
				icon={ScaleIcon}
				title="Evals"
				titleId="evals-title"
				description="Everything that scores an answer of an experiment."
				actions={
					<Button asChild variant="primary">
						<Link to="/evals/new">
							<PlusIcon size={14} aria-hidden="true" />
							New evaluator
						</Link>
					</Button>
				}
			/>
			<EvaluatorsTab />
		</div>
	);
}
