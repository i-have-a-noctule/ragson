import type { ReactNode } from "react";
import type { IconComponent } from "@/shared/ui/icons";

interface SectionProps {
	icon: IconComponent;
	title: ReactNode;
	titleId?: string;
	aside?: ReactNode;
	className?: string;
	children: ReactNode;
}

/** An unframed group: a heading row, then content on the parent surface (DESIGN.md, earned containers). */
export function Section({
	icon: Icon,
	title,
	titleId,
	aside,
	className,
	children,
}: SectionProps) {
	return (
		<section
			className={className ? `page-section ${className}` : "page-section"}
			aria-labelledby={titleId}
		>
			<header className="page-section-head">
				<h2 className="page-section-title" id={titleId}>
					<Icon aria-hidden="true" />
					{title}
				</h2>
				{aside}
			</header>
			{children}
		</section>
	);
}
