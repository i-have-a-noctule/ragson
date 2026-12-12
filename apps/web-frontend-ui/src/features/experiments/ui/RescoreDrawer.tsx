import { Dialog as DialogPrimitive } from "radix-ui";
import { useState } from "react";
import {
	EvaluatorChecklist,
	type EvaluatorChoice,
} from "@/features/evaluators";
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
	rescoreEvaluatorsOf,
} from "../model/rescore-plan";
import { scoringCallsPerAnswer } from "../model/run-plan";

interface RescoreDrawerProps {
	isOpen: boolean;
	experiment: Experiment;
	answerCount: number;
	onClose: () => void;
}

/** Level 3: picks the evaluators of a re-score and shows its paid calls before the click. */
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
	const storedChoices = choicesOfStored(evaluatorsOf(experiment));
	const [chosen, setChosen] = useState<EvaluatorChoice[]>(storedChoices);
	const callsPerAnswer = scoringCallsPerAnswer(
		decisionModel !== null,
		chosen.length,
	);

	const start = () =>
		rescore.mutate(rescoreEvaluatorsOf(chosen, storedChoices), {
			onSuccess: onClose,
		});

	if (providers.status === "loading")
		return <Loader size="block" label="Loading the decision model" />;

	return (
		<div className="drawer-body scroll-visible">
			<EvaluatorChecklist
				chosen={chosen}
				onChange={setChosen}
				disabledReason={
					decisionModel
						? null
						: "Evaluators need a decision model. Choose one for the decision role in Models."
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
					disabled={rescore.isPending || callsPerAnswer === 0}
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
