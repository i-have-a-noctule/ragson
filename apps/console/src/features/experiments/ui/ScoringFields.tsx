import {
	EvaluatorChecklist,
	type EvaluatorChoice,
} from "@/features/evaluators";
import { ROLE_LABELS } from "@/features/providers";
import { Alert } from "@/shared/ui/Alert";
import { ScaleIcon } from "@/shared/ui/icons";
import { BooleanSetting } from "@/shared/ui/SettingRow";
import type { ScoringSwitches } from "../model/experiment-types";
import { decidingChecks, SCORING_SWITCHES } from "../model/scoring-switches";

const listFormat = new Intl.ListFormat("en", { type: "conjunction" });

interface ScoringFieldsProps {
	scoring: ScoringSwitches;
	evaluators: readonly EvaluatorChoice[];
	hasDecisionModel: boolean;
	onScoringChange: (scoring: ScoringSwitches) => void;
	onEvaluatorsChange: (evaluators: EvaluatorChoice[]) => void;
}

/** What scores every answer, with the calls each choice costs: the form and the re-score share it. */
export function ScoringFields({
	scoring,
	evaluators,
	hasDecisionModel,
	onScoringChange,
	onEvaluatorsChange,
}: ScoringFieldsProps) {
	const isJudged = hasDecisionModel && scoring.judge;
	const offeredSwitches = SCORING_SWITCHES.filter(
		({ key }) => key !== "judge" || hasDecisionModel,
	);
	return (
		<div className="scoring-fields">
			<div className="setting-rows">
				{offeredSwitches.map(({ key, title, hint, cost }) => (
					<BooleanSetting
						key={key}
						id={`scoring-${key}`}
						title={title}
						hint={hint}
						recommendation={cost}
						defaultText="On"
						isChanged={!scoring[key]}
						checked={scoring[key]}
						onCheckedChange={(isOn) =>
							onScoringChange({ ...scoring, [key]: isOn })
						}
						onRestore={() => onScoringChange({ ...scoring, [key]: true })}
					/>
				))}
			</div>
			{!isJudged && (
				<Alert tone="notice">
					No judge: the winner is the contender whose answers pass the most
					checks. Checked here: {listFormat.format(decidingChecks(scoring))}.
				</Alert>
			)}
			<fieldset className="field">
				<legend className="field-label">
					<ScaleIcon className="field-label-icon" aria-hidden="true" />
					Other evaluators
				</legend>
				<p className="hint">
					Each evaluator scores every answer with one decision call. Its scores
					are evidence, never the verdict.
				</p>
				<EvaluatorChecklist
					chosen={evaluators}
					onChange={onEvaluatorsChange}
					disabledReason={
						hasDecisionModel
							? null
							: `The judge and the evaluators need a decision model. Choose one for ${ROLE_LABELS.decision} in Models.`
					}
				/>
			</fieldset>
		</div>
	);
}
