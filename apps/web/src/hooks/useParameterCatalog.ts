import { useCallback, useEffect, useState } from 'react';
import { listStrategyParameters, messageOf } from '@/lib/api';
import { loadOverrides, overridesForStrategies, writeStoredOverrides } from '@/lib/parameterOverrides';
import type { StrategyName, StrategyParameterOverrides } from '@/lib/schemas';
import type { ParameterCatalog } from './schemas';

const LOADING: ParameterCatalog = { state: { status: 'loading' }, overrides: {} };

async function readParameterCatalog(): Promise<ParameterCatalog> {
	try {
		const catalogs = await listStrategyParameters();
		return { state: { status: 'ready', catalogs }, overrides: loadOverrides(catalogs) };
	} catch (error) {
		return { state: { status: 'failed', message: messageOf(error, 'Could not load the parameters.') }, overrides: {} };
	}
}

export function useParameterCatalog() {
	const [parameterCatalog, setParameterCatalog] = useState<ParameterCatalog>(LOADING);

	const reload = useCallback(() => {
		setParameterCatalog(LOADING);
		void readParameterCatalog().then(setParameterCatalog);
	}, []);

	useEffect(reload, [reload]);

	const storeOverrides = useCallback((overrides: StrategyParameterOverrides) => {
		writeStoredOverrides(overrides);
		setParameterCatalog((current) => ({ ...current, overrides }));
	}, []);

	const { overrides } = parameterCatalog;
	const parameterOverridesFor = useCallback(
		(strategies: StrategyName[]) => overridesForStrategies(overrides, strategies),
		[overrides],
	);

	return { ...parameterCatalog, reload, storeOverrides, parameterOverridesFor };
}
