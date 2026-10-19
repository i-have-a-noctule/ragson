import { useState } from 'react';
import type { KnowledgeBasesState } from '@/hooks/schemas';
import { useExperiments } from '@/hooks/useExperiments';
import type { IndexCatalog } from '@/lib/indexes/schemas';
import type { ProviderSelections } from '@/lib/providers/schemas';
import type { StrategyName, StrategyParameterOverrides } from '@/lib/schemas';
import type { UnavailableStrategies } from '@/lib/strategies';
import { ExperimentComparisonView } from './ExperimentComparisonView';
import { ExperimentDetail } from './ExperimentDetail';
import { ExperimentForm } from './ExperimentForm';
import { ExperimentList } from './ExperimentList';

type ExperimentsView =
	| { kind: 'list' }
	| { kind: 'form' }
	| { kind: 'detail'; experimentId: string }
	| { kind: 'compare'; experimentId: string; baselineExperimentId: string };

interface ExperimentsSectionProps {
	knowledgeBases: KnowledgeBasesState;
	indexCatalog: IndexCatalog;
	isIndexCatalogLoaded: boolean;
	unavailableStrategies: UnavailableStrategies;
	providerSelections: ProviderSelections;
	parameterOverridesFor: (strategies: StrategyName[]) => StrategyParameterOverrides;
	onShowDatasets: () => void;
}

export function ExperimentsSection({
	knowledgeBases,
	indexCatalog,
	isIndexCatalogLoaded,
	unavailableStrategies,
	providerSelections,
	parameterOverridesFor,
	onShowDatasets,
}: ExperimentsSectionProps) {
	const [view, setView] = useState<ExperimentsView>({ kind: 'list' });
	const experiments = useExperiments();

	const showList = () => {
		setView({ kind: 'list' });
		void experiments.refresh();
	};

	if (view.kind === 'list') {
		return (
			<div className="workspace-section">
				<section className="intro" aria-labelledby="experiments-title">
					<h1 className="display" id="experiments-title">
						Experiments
					</h1>
					<p className="subhead">
						Run a dataset over one knowledge base with several architectures and compare the scores. Parameters come
						from Settings.
					</p>
				</section>
				<div className="history-toolbar">
					<button type="button" className="btn btn-primary" onClick={() => setView({ kind: 'form' })}>
						New experiment
					</button>
					<button type="button" className="btn btn-quiet" onClick={() => void experiments.refresh()}>
						Refresh
					</button>
				</div>
				<ExperimentList
					state={experiments.state}
					onOpen={(experimentId) => setView({ kind: 'detail', experimentId })}
					onRetry={() => void experiments.refresh()}
				/>
			</div>
		);
	}
	return (
		<div className="workspace-section">
			<div className="history-detail">
				<button type="button" className="btn btn-quiet" onClick={showList}>
					Back to experiments
				</button>
				{view.kind === 'form' && (
					<ExperimentForm
						knowledgeBases={knowledgeBases}
						indexCatalog={indexCatalog}
						isIndexCatalogLoaded={isIndexCatalogLoaded}
						unavailableStrategies={unavailableStrategies}
						providerSelections={providerSelections}
						parameterOverridesFor={parameterOverridesFor}
						onShowDatasets={onShowDatasets}
						onSubmitted={(experimentId) => {
							setView({ kind: 'detail', experimentId });
							void experiments.refresh();
						}}
					/>
				)}
				{view.kind === 'detail' && (
					<ExperimentDetail
						key={view.experimentId}
						experimentId={view.experimentId}
						onCompare={(baselineExperimentId) =>
							setView({ kind: 'compare', experimentId: view.experimentId, baselineExperimentId })
						}
					/>
				)}
				{view.kind === 'compare' && (
					<ExperimentComparisonView experimentId={view.experimentId} baselineExperimentId={view.baselineExperimentId} />
				)}
			</div>
		</div>
	);
}
