import type { ReactNode } from "react";
import { StepTabs } from "@/shared/ui/StepTabs";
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

/** The two steps of the index builder, each with its choices. */
export function IndexStepTabs({
	step,
	summaries,
	stepTwoBlocker,
	onStep,
}: IndexStepTabsProps) {
	return (
		<StepTabs
			label="Steps of the index"
			current={step}
			onStep={onStep}
			steps={INDEX_BUILD_STEPS.map((stepNumber) => ({
				step: stepNumber,
				title: INDEX_BUILD_STEP_TITLES[stepNumber],
				summary: summaries[stepNumber],
				isDone: stepNumber < step,
				blocker: stepNumber === 2 ? stepTwoBlocker : null,
			}))}
		/>
	);
}
