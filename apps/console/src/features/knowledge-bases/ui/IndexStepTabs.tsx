import type { ReactNode } from "react";
import { CheckIcon } from "@/shared/ui/icons";
import {
	INDEX_BUILD_STEP_TITLES,
	INDEX_BUILD_STEPS,
	type IndexBuildStep,
} from "../model/index-build-steps";

interface IndexStepTabsProps {
	step: IndexBuildStep;
	/** The choices of each step in one line, under its name. */
	summaries: Record<IndexBuildStep, ReactNode>;
	/** Why step 2 cannot open yet, or null when it can. */
	stepTwoBlocker: string | null;
	onStep: (step: IndexBuildStep) => void;
}

/** The two steps of the index builder, each with its choices. They stay in the step bar while the page scrolls. */
export function IndexStepTabs({
	step,
	summaries,
	stepTwoBlocker,
	onStep,
}: IndexStepTabsProps) {
	return (
		<nav aria-label="Steps of the index">
			<ol className="index-step-tabs">
				{INDEX_BUILD_STEPS.map((stepNumber) => {
					const isCurrent = stepNumber === step;
					const isDone = stepNumber < step;
					const blocker = stepNumber === 2 ? stepTwoBlocker : null;
					return (
						<li key={stepNumber}>
							<button
								type="button"
								className="index-step-tab"
								aria-current={isCurrent ? "step" : undefined}
								data-done={isDone || undefined}
								disabled={!isCurrent && blocker !== null}
								title={isCurrent ? undefined : (blocker ?? undefined)}
								onClick={() => onStep(stepNumber)}
							>
								<span className="index-step-tab-number">
									{isDone ? (
										<CheckIcon size={14} aria-label="Done" />
									) : (
										stepNumber
									)}
								</span>
								<span className="index-step-tab-text">
									<span className="index-step-tab-name">
										{INDEX_BUILD_STEP_TITLES[stepNumber]}
									</span>
									<span className="index-step-tab-summary">
										{summaries[stepNumber]}
									</span>
								</span>
							</button>
						</li>
					);
				})}
			</ol>
		</nav>
	);
}
