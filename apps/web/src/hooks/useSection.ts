import { useCallback, useEffect, useState } from 'react';
import type { AppSection } from '@/lib/run/schemas';

const SECTION_HASHES: Record<AppSection, string> = {
	experiment: '',
	chunking: '#chunking',
	history: '#history',
	settings: '#settings',
	providers: '#providers',
	infrastructure: '#infrastructure',
	datasets: '#datasets',
};

function sectionFromLocation(): AppSection {
	const hashedSection = Object.entries(SECTION_HASHES).find(([, hash]) => hash && hash === location.hash);
	return (hashedSection?.[0] as AppSection | undefined) ?? 'experiment';
}

export function useSection() {
	const [section, setSection] = useState<AppSection>(sectionFromLocation);

	useEffect(() => {
		const followHash = () => setSection(sectionFromLocation());
		window.addEventListener('hashchange', followHash);
		return () => window.removeEventListener('hashchange', followHash);
	}, []);

	const showSection = useCallback((nextSection: AppSection) => {
		history.replaceState(null, '', SECTION_HASHES[nextSection] || location.pathname);
		setSection(nextSection);
	}, []);

	return { section, showSection };
}
