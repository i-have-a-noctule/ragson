import { useCallback, useEffect, useState } from 'react';
import type { AppSection } from '@/lib/run/schemas';

const SECTION_HASHES: Record<AppSection, string> = {
	playground: '',
	experiments: '#experiments',
	chunking: '#chunking',
	history: '#history',
	settings: '#settings',
	providers: '#providers',
	infrastructure: '#infrastructure',
	datasets: '#datasets',
};

const isAppSection = (candidate: string): candidate is AppSection => Object.hasOwn(SECTION_HASHES, candidate);

function sectionFromLocation(): AppSection {
	const hashedSection = Object.keys(SECTION_HASHES)
		.filter(isAppSection)
		.find((section) => SECTION_HASHES[section] && SECTION_HASHES[section] === location.hash);
	return hashedSection ?? 'playground';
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
