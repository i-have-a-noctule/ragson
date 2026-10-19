import {
	Database,
	FlaskConical,
	History,
	Layers,
	MessageSquareText,
	Plug,
	Server,
	SlidersHorizontal,
	type LucideIcon,
} from 'lucide-react';
import type { AppSection } from '@/lib/run/schemas';

export interface SectionInfo {
	id: AppSection;
	label: string;
	shortcutKey: string;
	Icon: LucideIcon;
}

export const SECTIONS: SectionInfo[] = [
	{ id: 'playground', label: 'Playground', shortcutKey: '1', Icon: MessageSquareText },
	{ id: 'chunking', label: 'Knowledge bases', shortcutKey: '2', Icon: Layers },
	{ id: 'history', label: 'History', shortcutKey: '3', Icon: History },
	{ id: 'providers', label: 'Providers', shortcutKey: '4', Icon: Plug },
	{ id: 'settings', label: 'Settings', shortcutKey: '5', Icon: SlidersHorizontal },
	{ id: 'infrastructure', label: 'Infrastructure', shortcutKey: '6', Icon: Server },
	{ id: 'datasets', label: 'Datasets', shortcutKey: '7', Icon: Database },
	{ id: 'experiments', label: 'Experiments', shortcutKey: '8', Icon: FlaskConical },
];

export const sectionLabel = (section: AppSection) =>
	SECTIONS.find((candidate) => candidate.id === section)?.label ?? section;

export const sectionForShortcut = (key: string) => SECTIONS.find((candidate) => candidate.shortcutKey === key)?.id;
