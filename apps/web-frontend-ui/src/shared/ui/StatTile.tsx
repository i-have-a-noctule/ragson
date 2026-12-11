import type { ReactNode } from "react";
import type { IconComponent } from "@/shared/ui/icons";

interface StatTileProps {
	icon: IconComponent;
	label: string;
	value: ReactNode;
	note?: ReactNode;
	tone?: "alert" | "brand";
}

export function StatTile({
	icon: Icon,
	label,
	value,
	note,
	tone,
}: StatTileProps) {
	return (
		<div className="stat-tile" data-tone={tone}>
			<span className="stat-tile-label">
				<Icon aria-hidden="true" />
				{label}
			</span>
			<span className="stat-tile-value">{value}</span>
			{note && <span className="stat-tile-note">{note}</span>}
		</div>
	);
}

export function StatTiles({
	label,
	isLoading,
	children,
}: {
	label: string;
	isLoading?: boolean;
	children: ReactNode;
}) {
	return (
		<section className="stat-tiles" aria-label={label} aria-busy={isLoading}>
			{children}
		</section>
	);
}
