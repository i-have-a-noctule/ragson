import type { ReactNode } from "react";
import { Sidebar, SidebarContent, useSidebar } from "@/shared/ui/sidebar";

// The provider's open state belongs to the section rail, so on desktop the column ignores it and
// stays beside the rail as part of the screen; on mobile it is the sheet the workspace bar opens.
// The sticky viewport height goes in as utilities so it replaces the primitive's h-full.
const BESIDE_RAIL = "context-column sticky top-0 h-svh shrink-0";

export function ContextColumn({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	const { isMobile } = useSidebar();
	return (
		<Sidebar
			collapsible={isMobile ? "offcanvas" : "none"}
			aria-label={label}
			className={isMobile ? undefined : BESIDE_RAIL}
		>
			<SidebarContent className="sidebar">{children}</SidebarContent>
		</Sidebar>
	);
}
