import type { ReactNode } from "react";
import { Sidebar, SidebarContent } from "@/shared/ui/sidebar";

// On desktop the column starts at the fixed rail's edge and slides back under the rail when collapsed.
const BESIDE_RAIL =
	"md:left-(--rail-width) md:group-data-[collapsible=offcanvas]:left-[calc(var(--rail-width)-var(--sidebar-width))]";

export function ContextColumn({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	return (
		<Sidebar collapsible="offcanvas" aria-label={label} className={BESIDE_RAIL}>
			<SidebarContent className="sidebar">{children}</SidebarContent>
		</Sidebar>
	);
}
