import { PanelLeft } from 'lucide-react';
import { useSidebar } from '@/components/ui/sidebar';
import type { AppSection } from '@/lib/run/schemas';
import { sectionLabel } from './sections';

const MAC_PLATFORM_PATTERN = /Mac|iPhone|iPad/;

export function WorkspaceBar({ section }: { section: AppSection }) {
	const { toggleSidebar, isMobile, state, openMobile } = useSidebar();
	const isExpanded = isMobile ? openMobile : state === 'expanded';
	const shortcutKey = MAC_PLATFORM_PATTERN.test(navigator.userAgent) ? '⌘' : 'Ctrl';
	return (
		<div className="workspace-bar">
			<button
				type="button"
				className="sidebar-toggle"
				onClick={toggleSidebar}
				aria-expanded={isExpanded}
				aria-label={isExpanded ? 'Collapse the sidebar' : 'Expand the sidebar'}
				title={`Toggle the sidebar (${shortcutKey} + B)`}
			>
				<PanelLeft aria-hidden="true" />
			</button>
			<p className="workspace-bar-title">{sectionLabel(section)}</p>
		</div>
	);
}
