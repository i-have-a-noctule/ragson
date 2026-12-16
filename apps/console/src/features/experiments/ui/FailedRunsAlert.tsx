import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import type { Experiment } from "../model/experiment-types";
import { failedRunsOf } from "../model/failed-runs";

const FAILED_STATUS = "failed";
const SHOWN_FAILED_RUNS = 5;

const counted = (count: number, singular: string, plural: string) =>
	`${formatInt(count)} ${count === 1 ? singular : plural}`;

/** Why the whole experiment failed, on the main view, so a result without scores says why. */
export function ExperimentFailureAlert({
	experiment,
}: {
	experiment: Experiment;
}) {
	if (experiment.status !== FAILED_STATUS) return null;
	const failedRunCount = failedRunsOf(experiment.cases).length;
	return (
		<Alert>
			<span>
				{`This experiment failed${experiment.error ? `: ${experiment.error}` : ""}.`}
				{failedRunCount === 0 &&
					!experiment.error &&
					" No run recorded an error, so the failure happened before the first case."}
				{failedRunCount > 0 && " The Details tab names the failed runs."}
			</span>
		</Alert>
	);
}

/** The failed runs named on the Details tab, so the cause never needs the backend logs. */
export function FailedRunsAlert({
	experiment,
	names,
}: {
	experiment: Experiment;
	names: ReadonlyMap<string, string>;
}) {
	const failedRuns = failedRunsOf(experiment.cases);
	if (failedRuns.length === 0) return null;
	const shown = failedRuns.slice(0, SHOWN_FAILED_RUNS);
	const hiddenCount = failedRuns.length - shown.length;
	return (
		<Alert>
			<span>
				{`${counted(failedRuns.length, "run", "runs")} failed and count as wrong answers.`}
			</span>
			<ul className="failed-runs">
				{shown.map((failedRun) => (
					<li key={failedRun.key}>
						<strong>{names.get(failedRun.contenderId)}</strong>:{" "}
						{failedRun.question}
						<span className="failed-run-error" title={failedRun.error}>
							{failedRun.error}
						</span>
					</li>
				))}
			</ul>
			{hiddenCount > 0 && (
				<span>
					{counted(hiddenCount, "more failed run", "more failed runs")} on the
					Questions tab.
				</span>
			)}
		</Alert>
	);
}
