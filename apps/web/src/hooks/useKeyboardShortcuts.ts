import { useEffect } from 'react';
import { sectionForShortcut } from '@/components/shell/sections';
import type { AppSection } from '@/lib/run/schemas';

const SEARCH_KEY = 'k';
const TYPING_TARGET_SELECTOR = 'input, textarea, select, [contenteditable="true"]';

const isTypingIn = (target: EventTarget | null) =>
	target instanceof Element && target.closest(TYPING_TARGET_SELECTOR) !== null;

export function useKeyboardShortcuts(onOpenSearch: () => void, onSectionChange: (section: AppSection) => void) {
	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			const isSearchShortcut = event.key.toLowerCase() === SEARCH_KEY && (event.metaKey || event.ctrlKey);
			if (isSearchShortcut) {
				event.preventDefault();
				onOpenSearch();
				return;
			}
			const hasModifier = event.metaKey || event.ctrlKey || event.altKey || event.shiftKey;
			if (hasModifier || isTypingIn(event.target)) return;
			const section = sectionForShortcut(event.key);
			if (section) onSectionChange(section);
		};
		window.addEventListener('keydown', handleKeyDown);
		return () => window.removeEventListener('keydown', handleKeyDown);
	}, [onOpenSearch, onSectionChange]);
}
