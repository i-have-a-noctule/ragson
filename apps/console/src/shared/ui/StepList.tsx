import { CheckIcon } from "@/shared/ui/icons";

export type StepState = "done" | "current" | "upcoming" | "skipped";

export interface StepListItem {
	id: string;
	number: number;
	label: string;
	state: StepState;
	summary: string;
}

interface StepListProps {
	/** The accessible name of the list, for example "Steps to add a connection". */
	label: string;
	steps: readonly StepListItem[];
}

/** The steps of a multi-step screen, beside its form: done, current, upcoming or skipped. */
export function StepList({ label, steps }: StepListProps) {
	return (
		<nav aria-label={label}>
			<ol className="creation-steps">
				{steps.map((step) => (
					<li
						key={step.id}
						className="creation-step"
						data-state={step.state}
						aria-current={step.state === "current" ? "step" : undefined}
					>
						<span className="creation-step-number" aria-hidden="true">
							{step.state === "done" ? <CheckIcon /> : step.number}
						</span>
						<span className="creation-step-text">
							<span className="creation-step-label">
								<span className="sr-only">Step {step.number}: </span>
								{step.label}
							</span>
							<span className="creation-step-summary">{step.summary}</span>
						</span>
					</li>
				))}
			</ol>
		</nav>
	);
}
