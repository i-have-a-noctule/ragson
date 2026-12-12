import { useEffect } from "react";

const SEARCH_KEY = "k";
const TYPING_TARGET_SELECTOR =
	'input, textarea, select, [contenteditable="true"]';

const isTypingIn = (target: EventTarget | null) =>
	target instanceof Element && target.closest(TYPING_TARGET_SELECTOR) !== null;

export function useKeyboardShortcuts(
	onOpenSearch: () => void,
	onShortcutKey: (key: string) => void,
) {
	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			const isSearchShortcut =
				event.key.toLowerCase() === SEARCH_KEY &&
				(event.metaKey || event.ctrlKey);
			if (isSearchShortcut) {
				event.preventDefault();
				onOpenSearch();
				return;
			}
			const hasModifier =
				event.metaKey || event.ctrlKey || event.altKey || event.shiftKey;
			if (hasModifier || isTypingIn(event.target)) return;
			onShortcutKey(event.key);
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [onOpenSearch, onShortcutKey]);
}
