import type { ReactNode } from "react";
import type { IconComponent } from "@/shared/ui/icons";
import {
	CREATION_STEP_ORDER,
	type CreationStepId,
} from "../model/creation-steps";

interface CreationStepHeadingProps {
	step: CreationStepId;
	titleId: string;
	icon: IconComponent;
	children: ReactNode;
}

export function CreationStepHeading({
	step,
	titleId,
	icon: Icon,
	children,
}: CreationStepHeadingProps) {
	return (
		<div className="form-step-heading">
			<span className="form-step-number">
				Step {CREATION_STEP_ORDER.indexOf(step) + 1} of{" "}
				{CREATION_STEP_ORDER.length}
			</span>
			<h2 className="panel-title" id={titleId}>
				<Icon className="title-icon" aria-hidden="true" />
				{children}
			</h2>
		</div>
	);
}
