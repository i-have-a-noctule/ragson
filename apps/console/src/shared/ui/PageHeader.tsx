import type { ReactNode } from "react";
import type { IconComponent } from "@/shared/ui/icons";

interface PageHeaderProps {
	icon: IconComponent;
	title: ReactNode;
	titleId?: string;
	description?: ReactNode;
	actions?: ReactNode;
}

export function PageHeader({
	icon: Icon,
	title,
	titleId,
	description,
	actions,
}: PageHeaderProps) {
	return (
		<header className="page-head">
			<span className="page-head-icon" aria-hidden="true">
				<Icon />
			</span>
			<div className="page-head-text">
				<h1 className="display" id={titleId}>
					{title}
				</h1>
				{description && <p className="subhead">{description}</p>}
			</div>
			{actions && <div className="page-head-actions">{actions}</div>}
		</header>
	);
}
