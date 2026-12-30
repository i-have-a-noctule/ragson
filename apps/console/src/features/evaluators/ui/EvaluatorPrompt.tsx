import { variablesSent } from "../model/evaluator-form";
import { PromptSheet } from "./PromptSheet";

interface EvaluatorPromptProps {
	evaluator: {
		instruction: string;
		pass_criterion: string;
		fail_criterion: string;
	};
}

/** The prompt of a ready-made metric or of a metric of the user, on its details and on the Scoreboard. */
export function EvaluatorPrompt({ evaluator }: EvaluatorPromptProps) {
	return (
		<PromptSheet
			prompt={{
				instruction: evaluator.instruction,
				pass: evaluator.pass_criterion,
				fail: evaluator.fail_criterion,
			}}
			syntax="placeholder"
			ruleSyntax="reference"
			variableNames={variablesSent(evaluator.instruction)}
		/>
	);
}
