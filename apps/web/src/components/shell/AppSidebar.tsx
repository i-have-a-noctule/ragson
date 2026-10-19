import { Search } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { Sidebar, SidebarContent, SidebarRail, useSidebar } from '@/components/ui/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { BackendHealth } from '@/hooks/schemas';
import type { AppSection } from '@/lib/run/schemas';
import { SECTIONS, type SectionInfo } from './sections';

const MAC_PLATFORM_PATTERN = /Mac|iPhone|iPad/;

export const searchShortcutLabel = () => (MAC_PLATFORM_PATTERN.test(navigator.userAgent) ? '⌘K' : 'Ctrl K');

interface AppSidebarProps {
	section: AppSection;
	health: BackendHealth;
	onSectionChange: (section: AppSection) => void;
	onOpenSearch: () => void;
	children: ReactNode;
}

function RailTooltip({ label, children }: { label: string; children: ReactNode }) {
	const { state, isMobile } = useSidebar();
	return (
		<Tooltip>
			<TooltipTrigger asChild>{children}</TooltipTrigger>
			<TooltipContent side="right" hidden={state !== 'collapsed' || isMobile}>
				{label}
			</TooltipContent>
		</Tooltip>
	);
}

interface SectionButtonProps {
	sectionInfo: SectionInfo;
	isCurrent: boolean;
	onSelect: (section: AppSection) => void;
}

function SectionButton({ sectionInfo, isCurrent, onSelect }: SectionButtonProps) {
	const { Icon } = sectionInfo;
	return (
		<RailTooltip label={`${sectionInfo.label}, press ${sectionInfo.shortcutKey}`}>
			<button
				type="button"
				className="section-tab"
				aria-current={isCurrent ? 'page' : undefined}
				aria-keyshortcuts={sectionInfo.shortcutKey}
				onClick={() => onSelect(sectionInfo.id)}
			>
				<Icon aria-hidden="true" />
				<span className="section-tab-label">{sectionInfo.label}</span>
				<kbd aria-hidden="true">{sectionInfo.shortcutKey}</kbd>
			</button>
		</RailTooltip>
	);
}

function Brand({ health }: { health: BackendHealth }) {
	return (
		<div className="brand" data-state={health.state}>
			<RailTooltip label={`Ragson, ${health.text.toLowerCase()}`}>
				<a className="logo-mark" href="/" aria-label="Ragson, home">
					<img className="logo-icon" src="/icon-192.png" alt="" width="192" height="192" />
					<span className="logo-status" aria-hidden="true" />
				</a>
			</RailTooltip>
			<div className="brand-text">
				<span className="brand-name">Ragson</span>
				<p className="health" role="status">
					<span className="health-dot" aria-hidden="true" />
					<span className="health-text">{health.text}</span>
				</p>
			</div>
		</div>
	);
}

export function AppSidebar({ section, health, onSectionChange, onOpenSearch, children }: AppSidebarProps) {
	const { isMobile, setOpenMobile } = useSidebar();
	const selectSection = (nextSection: AppSection) => {
		onSectionChange(nextSection);
		if (isMobile) setOpenMobile(false);
	};
	const activeIndex = SECTIONS.findIndex((sectionInfo) => sectionInfo.id === section);
	const shortcutLabel = searchShortcutLabel();
	return (
		<Sidebar collapsible="icon" aria-label="Run settings">
			<SidebarContent className="sidebar grid content-start gap-5">
				<Brand health={health} />
				<RailTooltip label={`Search, ${shortcutLabel}`}>
					<button type="button" className="sidebar-search" aria-keyshortcuts="Meta+K Control+K" onClick={onOpenSearch}>
						<Search aria-hidden="true" />
						<span className="sidebar-search-label">Search runs and settings</span>
						<kbd aria-hidden="true">{shortcutLabel}</kbd>
					</button>
				</RailTooltip>
				<nav className="section-nav" aria-label="Sections" style={{ '--active-index': activeIndex } as CSSProperties}>
					<span className="section-nav-thumb" aria-hidden="true" />
					{SECTIONS.map((sectionInfo) => (
						<SectionButton
							key={sectionInfo.id}
							sectionInfo={sectionInfo}
							isCurrent={sectionInfo.id === section}
							onSelect={selectSection}
						/>
					))}
				</nav>
				{children}
			</SidebarContent>
			<SidebarRail />
		</Sidebar>
	);
}
