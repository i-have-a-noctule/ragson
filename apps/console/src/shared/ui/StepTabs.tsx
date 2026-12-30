import type { ReactNode } from "react";
import { CheckIcon } from "@/shared/ui/icons";

export interface StepTab<Step> {
	step: Step;
	title: string;
	/** The choices of the step in one line, under its name. */
	summary: ReactNode;
	isDone: boolean;
	/** Why the step cannot open yet, or null when it can. */
	blocker: string | null;
}

interface StepTabsProps<Step> {
	/** The accessible name of the list, for example "Steps of the index". */
	label: string;
	steps: readonly StepTab<Step>[];
	current: Step;
	onStep: (step: Step) => void;
}

/** The steps of a form on one screen. They take the place of the heading in the step bar, so they stay on screen. */
export function StepTabs<Step extends string | number>({
	label,
	steps,
	current,
	onStep,
}: StepTabsProps<Step>) {
	return (
		<nav aria-label={label}>
			<ol className="step-tabs">
				{steps.map(({ step, title, summary, isDone, blocker }, position) => {
					const isCurrent = step === current;
					return (
						<li key={step}>
							<button
								type="button"
								className="step-tab"
								aria-current={isCurrent ? "step" : undefined}
								data-done={isDone || undefined}
								disabled={!isCurrent && blocker !== null}
								title={isCurrent ? undefined : (blocker ?? undefined)}
								onClick={() => onStep(step)}
							>
								<span className="step-tab-number">
									{isDone ? (
										<CheckIcon size={14} aria-label="Done" />
									) : (
										position + 1
									)}
								</span>
								<span className="step-tab-text">
									<span className="step-tab-name">{title}</span>
									<span className="step-tab-summary">{summary}</span>
								</span>
							</button>
						</li>
					);
				})}
			</ol>
		</nav>
	);
}
