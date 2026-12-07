import { RefreshCw } from "lucide-react";
import { useRotatingMessage } from "@/shared/hooks/useRotatingMessage";
import { type ProgressUpdate, progressPercent } from "@/shared/lib/progress";
import { ProgressBar } from "@/shared/ui/ProgressBar";
import { StatusPill } from "@/shared/ui/StatusPill";
import { processingStageViews } from "../model/draft-steps";
import type {
	DraftMode,
	DraftStatus,
} from "../model/knowledge-base-draft-types";
import { BUNDLE_MESSAGES } from "../model/progress-messages";
import { knowledgeBaseProgressCaption } from "../model/progress-steps";

const STAGE_PILLS = {
	done: <StatusPill status="done" />,
	running: <StatusPill status="running" />,
	pending: <StatusPill status="pending" label="Waiting" />,
} as const;

export function DraftProgress({
	status,
	mode,
	progress,
	profilesTables,
}: {
	status: DraftStatus;
	mode: DraftMode;
	progress: ProgressUpdate | null | undefined;
	/** Some upload is a table that gets a profile, which is a stage of its own. */
	profilesTables: boolean;
}) {
	const message = useRotatingMessage(BUNDLE_MESSAGES);
	return (
		<section className="block" aria-labelledby="draft-progress-title">
			<div className="block-head">
				<h2 className="panel-title" id="draft-progress-title">
					<RefreshCw className="title-icon" aria-hidden="true" />
					Building the knowledge base
				</h2>
				<p className="hint">
					This page updates on its own. Large uploads take a few minutes.
				</p>
			</div>
			<ol className="draft-stages" aria-live="polite">
				{processingStageViews({
					mode,
					status,
					progressStep: progress?.step,
					profilesTables,
				}).map((stage) => (
					<li key={stage.key} className="draft-stage" data-state={stage.state}>
						<span>{stage.label}</span>
						{STAGE_PILLS[stage.state]}
					</li>
				))}
			</ol>
			<ProgressBar
				percent={progressPercent(progress)}
				label="Bundle build progress"
				caption={knowledgeBaseProgressCaption(progress)}
				message={message}
			/>
		</section>
	);
}
