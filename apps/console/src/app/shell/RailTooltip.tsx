import type { ReactNode } from "react";

import { useSidebar } from "@/shared/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

// Labels are visible while the rail is expanded, so the tooltip only names icons shown on their own.
export function RailTooltip({
	label,
	isLabelVisible,
	children,
}: {
	label: string;
	isLabelVisible: boolean;
	children: ReactNode;
}) {
	const { isMobile } = useSidebar();
	if (isLabelVisible && !isMobile) return children;
	return (
		<Tooltip>
			<TooltipTrigger asChild>{children}</TooltipTrigger>
			<TooltipContent side={isMobile ? "bottom" : "right"}>
				{label}
			</TooltipContent>
		</Tooltip>
	);
}
