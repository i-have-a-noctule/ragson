import { Link } from "@tanstack/react-router";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ArrowRightIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { OptionCheckbox } from "@/shared/ui/OptionCheckbox";
import { useEvaluators } from "../api/evaluator-queries";
import {
	choiceOf,
	isChosen,
	MAXIMUM_EVALUATORS,
	withChoiceToggled,
} from "../model/evaluator-choices";
import {
	EVALUATOR_SOURCE_LABELS,
	evaluatorSummaryOf,
} from "../model/evaluator-form";
import type { EvaluatorChoice } from "../model/evaluator-types";

interface EvaluatorChecklistProps {
	chosen: readonly EvaluatorChoice[];
	onChange: (chosen: EvaluatorChoice[]) => void;
	/** Why no evaluator can be added, such as a missing decision model; a chosen one can still be removed. */
	disabledReason: string | null;
}

/** The evaluators an experiment scores every answer with: built in first, then saved. */
export function EvaluatorChecklist({
	chosen,
	onChange,
	disabledReason,
}: EvaluatorChecklistProps) {
	const evaluators = useEvaluators();
	const isFull = chosen.length >= MAXIMUM_EVALUATORS;

	if (evaluators.isPending)
		return <Loader size="inline" label="Loading the evaluators" />;
	if (evaluators.isError)
		return (
			<Alert>
				{messageOf(evaluators.error, "Could not load the evaluators.")}
			</Alert>
		);

	return (
		<div className="evaluator-checklist">
			{disabledReason && <p className="hint">{disabledReason}</p>}
			{evaluators.data.evaluators.map((evaluator) => {
				const choice = choiceOf(evaluator);
				const isChecked = isChosen(chosen, choice);
				const isBlocked = !isChecked && (disabledReason !== null || isFull);
				return (
					<OptionCheckbox
						key={`${evaluator.source}:${evaluator.evaluator_id}`}
						isLight
						title={evaluator.name}
						meta={`${EVALUATOR_SOURCE_LABELS[evaluator.source]} · ${evaluatorSummaryOf(evaluator)}`}
						checked={isChecked}
						disabled={isBlocked}
						tooltip={
							isFull && !isChecked
								? `An experiment takes at most ${MAXIMUM_EVALUATORS} evaluators`
								: undefined
						}
						onCheckedChange={(isNowChecked) =>
							onChange(withChoiceToggled(chosen, choice, isNowChecked))
						}
					/>
				);
			})}
			<Button asChild variant="text">
				<Link to="/prompts" search={{ tab: "evaluators" }}>
					Manage evaluators
					<ArrowRightIcon size={14} aria-hidden="true" />
				</Link>
			</Button>
		</div>
	);
}
