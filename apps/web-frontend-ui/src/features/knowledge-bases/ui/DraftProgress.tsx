import { StatusPill } from "@/shared/ui/StatusPill";
import { processingStagesFor, stageStateOf } from "../model/draft-steps";
import type {
	DraftMode,
	DraftStatus,
} from "../model/knowledge-base-draft-types";

const STAGE_PILLS = {
	done: <StatusPill status="done" />,
	running: <StatusPill status="running" />,
	pending: <StatusPill status="pending" label="Waiting" />,
} as const;

export function DraftProgress({
	status,
	mode,
}: {
	status: DraftStatus;
	mode: DraftMode;
}) {
	return (
		<section className="block" aria-labelledby="draft-progress-title">
			<div className="block-head">
				<h2 className="panel-title" id="draft-progress-title">
					Building the knowledge base
				</h2>
				<p className="hint">
					This page updates on its own. Large uploads take a few minutes.
				</p>
			</div>
			<ol className="draft-stages" aria-live="polite">
				{processingStagesFor(mode).map((stage) => {
					const state = stageStateOf(stage.status, status);
					return (
						<li key={stage.status} className="draft-stage" data-state={state}>
							<span>{stage.label}</span>
							{STAGE_PILLS[state]}
						</li>
					);
				})}
			</ol>
		</section>
	);
}
