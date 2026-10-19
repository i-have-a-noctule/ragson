import { PROVIDER_ROLES, ROLE_LABELS } from '../providers/schemas';
import { chosenProviders } from '../run/requests';
import type { StrategyName, StrategyParameterOverrides } from '../schemas';
import { STRATEGIES } from '../strategies';
import type { UnavailableStrategies } from '../strategies';
import type { ExperimentDraft, ExperimentRequestRead } from './schemas';

export const comparedStrategies = (strategies: ReadonlySet<StrategyName>, unavailableStrategies: UnavailableStrategies) =>
	STRATEGIES.map((strategy) => strategy.id).filter(
		(strategyName) => strategies.has(strategyName) && !unavailableStrategies.has(strategyName),
	);

export function readExperimentRequest(
	draft: ExperimentDraft,
	parameterOverridesFor: (strategies: StrategyName[]) => StrategyParameterOverrides,
): ExperimentRequestRead {
	const name = draft.name.trim();
	if (!name) return { ok: false, message: 'Name the experiment first.' };
	if (!draft.knowledgeBaseId) return { ok: false, message: 'Pick a knowledge base.' };
	if (!draft.datasetId) return { ok: false, message: 'Pick a dataset assigned to that knowledge base.' };
	const strategies = comparedStrategies(draft.strategies, draft.unavailableStrategies);
	if (strategies.length === 0) return { ok: false, message: 'Pick at least one architecture to compare.' };
	if (draft.indexIds.length === 0) return { ok: false, message: 'Pick at least one index to run against.' };
	const roleMissingModel = PROVIDER_ROLES.find((role) => draft.providers[role] && !draft.providers[role]?.model.trim());
	if (roleMissingModel) return { ok: false, message: `Pick a model for ${ROLE_LABELS[roleMissingModel]} or set it back to Default.` };
	const isBaselineCompared = draft.baselineStrategy !== null && strategies.includes(draft.baselineStrategy);
	return {
		ok: true,
		request: {
			name,
			dataset_id: draft.datasetId,
			knowledge_base_id: draft.knowledgeBaseId,
			strategies,
			index_ids: draft.indexIds,
			providers: chosenProviders(draft.providers),
			parameters: parameterOverridesFor(strategies),
			baseline_strategy: isBaselineCompared ? draft.baselineStrategy : null,
		},
	};
}
