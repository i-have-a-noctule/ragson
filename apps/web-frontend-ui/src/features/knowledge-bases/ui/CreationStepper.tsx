import { CheckIcon } from "@/shared/ui/icons";
import type { CreationStepView } from "../model/creation-steps";

export function CreationStepper({
	steps,
}: {
	steps: readonly CreationStepView[];
}) {
	return (
		<nav aria-label="Steps to create a knowledge base">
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
