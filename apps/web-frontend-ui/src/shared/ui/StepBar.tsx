import type { ReactNode } from "react";

interface StepBarProps {
	heading: ReactNode;
	actions?: ReactNode;
}

export function StepBar({ heading, actions }: StepBarProps) {
	return (
		<div className="step-bar">
			{heading}
			{actions && <div className="run-actions step-bar-actions">{actions}</div>}
		</div>
	);
}
