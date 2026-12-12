import { Dialog as DialogPrimitive } from "radix-ui";
import { useState } from "react";
import { useProviders, useRoleDefault } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { RefreshIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import { useRescoreExperiment } from "../api/experiment-mutations";
import { evaluatorsOf } from "../model/custom-metrics";
import type { Experiment } from "../model/experiment-types";
import {
	choicesOfStored,
	describeRescoreCalls,
	rescoreBodyOf,
	type ScoringChoice,
} from "../model/rescore-plan";
import { scoringCallsPerAnswer } from "../model/run-plan";
import { isScoringChanged } from "../model/scoring-switches";
import { ScoringFields } from "./ScoringFields";

interface RescoreDrawerProps {
	isOpen: boolean;
	experiment: Experiment;
	answerCount: number;
	onClose: () => void;
}

/** Level 3: picks what a re-score scores and shows its paid calls before the click. */
export function RescoreDrawer({
	isOpen,
	experiment,
	answerCount,
	onClose,
}: RescoreDrawerProps) {
	return (
		<SideDrawer
			isOpen={isOpen}
			title="Re-score answers"
			description="The judge and the evaluators score every stored answer again. The answers stay."
			onClose={onClose}
		>
			{isOpen && (
				<RescoreBody
					experiment={experiment}
					answerCount={answerCount}
					onClose={onClose}
				/>
			)}
		</SideDrawer>
	);
}

function RescoreBody({
	experiment,
	answerCount,
	onClose,
}: Omit<RescoreDrawerProps, "isOpen">) {
	const providers = useProviders();
	const decisionModel = useRoleDefault("decision");
	const rescore = useRescoreExperiment(experiment.experiment_id);
	const stored: ScoringChoice = {
		evaluators: choicesOfStored(evaluatorsOf(experiment)),
		scoring: experiment.scoring,
	};
	const [chosen, setChosen] = useState<ScoringChoice>(stored);
	const callsPerAnswer = scoringCallsPerAnswer(
		decisionModel !== null && chosen.scoring.judge,
		chosen.evaluators.length,
	);

	// Turning the judge off leaves nothing to pay, and it is still a re-score to run.
	const hasNothingToScore =
		callsPerAnswer === 0 && !isScoringChanged(chosen.scoring, stored.scoring);

	const start = () =>
		rescore.mutate(rescoreBodyOf(chosen, stored), { onSuccess: onClose });

	if (providers.status === "loading")
		return <Loader size="block" label="Loading the decision model" />;

	return (
		<div className="drawer-body scroll-visible">
			<ScoringFields
				scoring={chosen.scoring}
				evaluators={chosen.evaluators}
				hasDecisionModel={decisionModel !== null}
				onScoringChange={(scoring) =>
					setChosen((current) => ({ ...current, scoring }))
				}
				onEvaluatorsChange={(evaluators) =>
					setChosen((current) => ({ ...current, evaluators }))
				}
			/>
			<p className="mc-sub mc-mono">
				{describeRescoreCalls(answerCount, callsPerAnswer)}
			</p>
			{rescore.isError && (
				<Alert>
					{messageOf(rescore.error, "Could not start the re-score.")}
				</Alert>
			)}
			<div className="drawer-actions">
				<Button asChild variant="quiet">
					<DialogPrimitive.Close>Cancel</DialogPrimitive.Close>
				</Button>
				<Button
					type="button"
					variant="primary"
					disabled={rescore.isPending || hasNothingToScore}
					aria-busy={rescore.isPending || undefined}
					onClick={start}
				>
					<RefreshIcon size={14} aria-hidden="true" />
					{`Re-score ${answerCount} ${answerCount === 1 ? "answer" : "answers"}`}
				</Button>
			</div>
		</div>
	);
}
