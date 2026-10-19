import { PanelLeft } from 'lucide-react';
import { useSidebar } from '@/components/ui/sidebar';
import type { AppSection } from '@/lib/run/schemas';
import { sectionLabel } from './sections';

const MAC_PLATFORM_PATTERN = /Mac|iPhone|iPad/;

interface WorkspaceBarProps {
	section: AppSection;
	contextLabel: string | null;
}

export function WorkspaceBar({ section, contextLabel }: WorkspaceBarProps) {
	const { toggleSidebar, isMobile, state, openMobile } = useSidebar();
	const isExpanded = isMobile ? openMobile : state === 'expanded';
	const shortcutKey = MAC_PLATFORM_PATTERN.test(navigator.userAgent) ? '⌘' : 'Ctrl';
	return (
		<div className="workspace-bar">
			{contextLabel && (
				<button
					type="button"
					className="sidebar-toggle"
					onClick={toggleSidebar}
					aria-expanded={isExpanded}
					aria-label={isExpanded ? `Hide ${contextLabel.toLowerCase()}` : `Show ${contextLabel.toLowerCase()}`}
					title={`Toggle ${contextLabel.toLowerCase()} (${shortcutKey} + B)`}
				>
					<PanelLeft aria-hidden="true" />
				</button>
			)}
			<p className="workspace-bar-title">
				<span>Ragson</span>
				<span aria-hidden="true">/</span>
				<span className="workspace-bar-section">{sectionLabel(section)}</span>
			</p>
		</div>
	);
}
