import { Link } from "@tanstack/react-router";
import { ManageUsageLink } from "@/features/providers";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ArrowRightIcon } from "@/shared/ui/icons";
import type { Experiment } from "../model/experiment-types";

const PLAN_PROVIDER_TYPE = "chatgpt_plan";

/** Why an experiment has no winner: the user cancelled it, or a provider account paused. */
export function StoppedExperimentNotice({
	experiment,
	missingAnswers,
}: {
	experiment: Experiment;
	missingAnswers: number;
}) {
	if (!experiment.stopped_reason)
		return (
			<Alert tone="notice">
				<span>
					This experiment was cancelled, so its contenders did not answer the
					same questions and none wins. Re-score ranks the answers that
					finished. Resume runs the missing ones on the index as it is now.
				</span>
			</Alert>
		);
	const plan = experiment.providers_used?.find(
		(provider) => provider.provider_type === PLAN_PROVIDER_TYPE,
	);
	const allAnswers = experiment.cases.length * experiment.contenders.length;
	return (
		<Alert tone="notice">
			<strong>{experiment.stopped_reason}</strong>
			<span>
				{`${formatInt(missingAnswers)} of ${formatInt(allAnswers)} answers are missing, so no contender wins yet. Once the account works again, Resume runs and scores only those, on the index as it is now.`}
				{plan && " Calls outside your plan are paid."}
			</span>
			{plan && (
				<span className="alert-links">
					<ManageUsageLink />
					<Button asChild variant="text">
						<Link
							to="/providers/connections/$connectionId"
							params={{ connectionId: plan.connection_id }}
						>
							Open the connection
							<ArrowRightIcon size={14} aria-hidden="true" />
						</Link>
					</Button>
				</span>
			)}
		</Alert>
	);
}
