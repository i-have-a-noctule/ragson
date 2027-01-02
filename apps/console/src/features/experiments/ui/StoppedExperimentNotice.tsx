import { Link } from "@tanstack/react-router";
import { ManageUsageLink, useProviders } from "@/features/providers";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ArrowRightIcon } from "@/shared/ui/icons";
import type { Experiment } from "../model/experiment-types";
import { stoppedPlanOf } from "../model/stopped-plan";

/** Why an experiment has no winner: the user cancelled it, or a provider account paused. */
export function StoppedExperimentNotice({
	experiment,
	missingAnswers,
}: {
	experiment: Experiment;
	missingAnswers: number;
}) {
	const providers = useProviders();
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
	const plan =
		providers.status === "ready"
			? stoppedPlanOf(experiment, providers.catalog.types)
			: null;
	const allAnswers = experiment.cases.length * experiment.contenders.length;
	return (
		<Alert tone="notice">
			<strong>{experiment.stopped_reason}</strong>
			<span>
				{`${formatInt(missingAnswers)} of ${formatInt(allAnswers)} answers are missing, so no contender wins yet. Once the account works again, Resume runs and scores only those, on the index as it is now.`}
				{plan && " Calls outside your subscription are paid."}
			</span>
			{plan && (
				<span className="alert-links">
					<ManageUsageLink subscription={plan.subscription} />
					<Button asChild variant="text">
						<Link
							to="/providers/connections/$connectionId"
							params={{ connectionId: plan.connectionId }}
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
