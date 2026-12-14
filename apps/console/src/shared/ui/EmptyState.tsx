import type { ReactNode } from "react";
import type { IconComponent } from "@/shared/ui/icons";

interface EmptyStateProps {
	icon: IconComponent;
	title: string;
	children: ReactNode;
	action?: ReactNode;
}

/** What is missing, why it matters, and the one action that fills it. */
export function EmptyState({
	icon: Icon,
	title,
	children,
	action,
}: EmptyStateProps) {
	return (
		<div className="empty-state">
			<span className="empty-state-icon" aria-hidden="true">
				<Icon />
			</span>
			<p className="empty-state-title">{title}</p>
			<p className="empty-state-body">{children}</p>
			{action}
		</div>
	);
}
