import type { ReactNode } from 'react';
import { Sidebar, SidebarContent } from '@/components/ui/sidebar';

// The column sits right of the fixed rail, so on desktop it starts at the rail's edge and slides
// back under the rail when collapsed. On mobile the Sidebar renders as a sheet and ignores these.
const BESIDE_RAIL =
	'md:left-(--rail-width) md:group-data-[collapsible=offcanvas]:left-[calc(var(--rail-width)-var(--sidebar-width))]';

export function ContextColumn({ label, children }: { label: string; children: ReactNode }) {
	return (
		<Sidebar collapsible="offcanvas" aria-label={label} className={BESIDE_RAIL}>
			<SidebarContent className="sidebar">{children}</SidebarContent>
		</Sidebar>
	);
}
