import { Search } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { useSidebar } from '@/components/ui/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { BackendHealth } from '@/hooks/schemas';
import type { AppSection } from '@/lib/run/schemas';
import { SECTIONS } from './sections';

const MAC_PLATFORM_PATTERN = /Mac|iPhone|iPad/;

const searchShortcutLabel = () => (MAC_PLATFORM_PATTERN.test(navigator.userAgent) ? '⌘K' : 'Ctrl K');

interface SectionRailProps {
	section: AppSection;
	health: BackendHealth;
	onSectionChange: (section: AppSection) => void;
	onOpenSearch: () => void;
}

function RailTooltip({ label, children }: { label: string; children: ReactNode }) {
	const { isMobile } = useSidebar();
	return (
		<Tooltip>
			<TooltipTrigger asChild>{children}</TooltipTrigger>
			<TooltipContent side={isMobile ? 'bottom' : 'right'}>{label}</TooltipContent>
		</Tooltip>
	);
}

export function SectionRail({ section, health, onSectionChange, onOpenSearch }: SectionRailProps) {
	const activeIndex = SECTIONS.findIndex((sectionInfo) => sectionInfo.id === section);
	const shortcutLabel = searchShortcutLabel();
	return (
		<nav className="rail" aria-label="Sections">
			<div className="rail-brand" data-state={health.state}>
				<RailTooltip label={`Ragson, ${health.text.toLowerCase()}`}>
					<a className="rail-logo" href="/" aria-label="Ragson, home">
						<img src="/icon-192.png" alt="" width="192" height="192" />
						<span className="rail-health" aria-hidden="true" />
					</a>
				</RailTooltip>
				<p className="sr-only" role="status">
					{health.text}
				</p>
			</div>
			<RailTooltip label={`Search runs and settings, ${shortcutLabel}`}>
				<button
					type="button"
					className="rail-item"
					aria-label="Search runs and settings"
					aria-keyshortcuts="Meta+K Control+K"
					onClick={onOpenSearch}
				>
					<Search aria-hidden="true" />
				</button>
			</RailTooltip>
			<div className="rail-sections" style={{ '--active-index': activeIndex } as CSSProperties}>
				<span className="rail-thumb" aria-hidden="true" />
				{SECTIONS.map(({ id, label, shortcutKey, Icon }) => (
					<RailTooltip key={id} label={`${label}, press ${shortcutKey}`}>
						<button
							type="button"
							className="rail-item"
							aria-label={label}
							aria-current={id === section ? 'page' : undefined}
							aria-keyshortcuts={shortcutKey}
							onClick={() => onSectionChange(id)}
						>
							<Icon aria-hidden="true" />
						</button>
					</RailTooltip>
				))}
			</div>
		</nav>
	);
}
