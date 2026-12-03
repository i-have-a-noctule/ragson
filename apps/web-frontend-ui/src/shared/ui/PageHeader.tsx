import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface PageHeaderProps {
	icon: LucideIcon;
	title: ReactNode;
	titleId?: string;
	eyebrow?: string;
	description?: ReactNode;
	actions?: ReactNode;
}

export function PageHeader({
	icon: Icon,
	title,
	titleId,
	eyebrow,
	description,
	actions,
}: PageHeaderProps) {
	return (
		<header className="page-head">
			<span className="page-head-icon" aria-hidden="true">
				<Icon />
			</span>
			<div className="page-head-text">
				{eyebrow && <span className="inspector-eyebrow">{eyebrow}</span>}
				<h1 className="display" id={titleId}>
					{title}
				</h1>
				{description && <p className="subhead">{description}</p>}
			</div>
			{actions && <div className="page-head-actions">{actions}</div>}
		</header>
	);
}
