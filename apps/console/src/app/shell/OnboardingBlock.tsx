import { Link } from "@tanstack/react-router";
import { IconButton } from "@/shared/ui/IconButton";
import {
	ArrowRightIcon,
	CheckIcon,
	RocketIcon,
	XIcon,
} from "@/shared/ui/icons";
import { Meter } from "@/shared/ui/Panel";
import { useOnboardingHidden } from "./onboarding-state";
import type { OnboardingStep } from "./onboarding-steps";
import { RailTooltip } from "./RailTooltip";
import { useOnboarding } from "./useOnboarding";

function OnboardingStepLink({
	step,
	position,
}: {
	step: OnboardingStep;
	position: number;
}) {
	const isCurrent = step.state === "current";
	return (
		<Link
			{...step.link}
			className="rail-onboarding-step"
			data-state={step.state}
			aria-current={isCurrent ? "step" : undefined}
		>
			<span className="rail-onboarding-marker" aria-hidden="true">
				{step.state === "done" ? <CheckIcon /> : position}
			</span>
			<span className="rail-onboarding-label">
				{step.label}
				{step.state === "done" && <span className="sr-only">, done</span>}
			</span>
			{isCurrent && <ArrowRightIcon aria-hidden="true" />}
		</Link>
	);
}

function OnboardingSteps({
	isExpanded,
	hide,
}: {
	isExpanded: boolean;
	hide: () => void;
}) {
	const progress = useOnboarding();
	if (!progress) return null;
	const { steps, doneCount } = progress;
	const currentStep = steps.find((step) => step.state === "current");
	if (!currentStep) return null;
	const countLabel = `${doneCount} of ${steps.length}`;

	if (!isExpanded)
		return (
			<section className="rail-onboarding" aria-label="Get started">
				<RailTooltip
					label={`Get started, ${countLabel}`}
					isLabelVisible={false}
				>
					<Link {...currentStep.link} className="rail-item">
						<RocketIcon aria-hidden="true" />
						<span className="sr-only">
							Get started, {countLabel}: {currentStep.label}
						</span>
					</Link>
				</RailTooltip>
			</section>
		);

	return (
		<section
			className="rail-onboarding"
			aria-labelledby="rail-onboarding-title"
		>
			<div className="rail-onboarding-head">
				<h2 className="rail-group-label" id="rail-onboarding-title">
					<RocketIcon aria-hidden="true" />
					Get started
					<span className="rail-onboarding-count">{countLabel}</span>
				</h2>
				<IconButton icon={XIcon} label="Hide get started" onClick={hide} />
			</div>
			<Meter
				fraction={doneCount / steps.length}
				label={`${countLabel} steps done`}
				isBest
			/>
			<ol className="rail-onboarding-steps">
				{steps.map((step, position) => (
					<li key={step.id}>
						<OnboardingStepLink step={step} position={position + 1} />
					</li>
				))}
			</ol>
		</section>
	);
}

/** The setup order of a new install, until every step is done or the user hides it. */
export function OnboardingBlock({ isExpanded }: { isExpanded: boolean }) {
	const { isHidden, hide } = useOnboardingHidden();
	return isHidden ? null : (
		<OnboardingSteps isExpanded={isExpanded} hide={hide} />
	);
}
