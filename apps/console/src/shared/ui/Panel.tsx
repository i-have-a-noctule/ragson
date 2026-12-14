import type { ReactNode } from "react";
import type { IconComponent } from "@/shared/ui/icons";

export type PanelSpan = 3 | 4 | 5 | 6 | 7 | 8 | 9 | 12;

interface PanelProps {
	icon: IconComponent;
	title: ReactNode;
	titleId?: string;
	span?: PanelSpan;
	aside?: ReactNode;
	tone?: "alert";
	className?: string;
	children: ReactNode;
}

export function Panel({
	icon: Icon,
	title,
	titleId,
	span = 12,
	aside,
	tone,
	className,
	children,
}: PanelProps) {
	return (
		<section
			className={className ? `mc-panel ${className}` : "mc-panel"}
			style={{ "--span": span }}
			data-tone={tone}
			aria-labelledby={titleId}
		>
			<header className="mc-panel-head">
				<h2 className="mc-panel-title" id={titleId}>
					<Icon aria-hidden="true" />
					{title}
				</h2>
				{aside}
			</header>
			{children}
		</section>
	);
}

export function PanelGrid({
	label,
	children,
}: {
	label?: string;
	children: ReactNode;
}) {
	if (label)
		return (
			<section className="mc-grid" aria-label={label}>
				{children}
			</section>
		);
	return <div className="mc-grid">{children}</div>;
}

export function Meter({
	fraction,
	label,
	isBest,
}: {
	fraction: number;
	label: string;
	isBest?: boolean;
}) {
	const percent = Math.round(Math.min(Math.max(fraction, 0), 1) * 100);
	// Decorative: every meter sits next to its value as text, which screen readers read instead.
	return (
		<span
			className="meter"
			data-best={isBest || undefined}
			title={label}
			aria-hidden="true"
		>
			<i style={{ width: `${percent}%` }} />
		</span>
	);
}
