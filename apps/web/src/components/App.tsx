import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChunkingSection } from '@/components/chunking/ChunkingSection';
import { DatasetsSection } from '@/components/datasets/DatasetsSection';
import { ExperimentsSection } from '@/components/experiments/ExperimentsSection';
import { PlaygroundSection } from '@/components/playground/PlaygroundSection';
import { PlaygroundSettings } from '@/components/playground/PlaygroundSettings';
import { HistorySection } from '@/components/history/HistorySection';
import { InfrastructureSection } from '@/components/infrastructure/InfrastructureSection';
import { ParameterSettings } from '@/components/parameters/ParameterSettings';
import { ParametersSection } from '@/components/parameters/ParametersSection';
import { ProvidersSection } from '@/components/providers/ProvidersSection';
import { ProviderRolePickers } from '@/components/shared/ProviderRolePickers';
import { AppSidebar } from '@/components/shell/AppSidebar';
import { CommandPalette } from '@/components/shell/CommandPalette';
import { WorkspaceBar } from '@/components/shell/WorkspaceBar';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { useBackendConnection } from '@/hooks/useBackendConnection';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { usePlaygroundRun } from '@/hooks/usePlaygroundRun';
import { useIndexCatalog } from '@/hooks/useIndexCatalog';
import { useInfrastructure } from '@/hooks/useInfrastructure';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useParameterCatalog } from '@/hooks/useParameterCatalog';
import { useProviders } from '@/hooks/useProviders';
import { useSection } from '@/hooks/useSection';
import { getExecution, messageOf } from '@/lib/api';
import { DEFAULT_INDEX_ID } from '@/lib/chunking';
import { indexDescriptionsFor, selectableIndexes } from '@/lib/indexes/catalog';
import { scrollBehavior } from '@/lib/motion';
import { readStoredSelections, writeStoredSelections } from '@/lib/providerSelections';
import type { ProviderSelection, ProviderSelections } from '@/lib/providers/schemas';
import { readBatchRequest } from '@/lib/run/requests';
import type { AppSection } from '@/lib/run/schemas';
import type { ExecutionRecord, KnowledgeBaseInfo, StrategyName } from '@/lib/schemas';
import { NO_UNAVAILABLE_STRATEGIES, STRATEGIES, unavailableStrategiesOf } from '@/lib/strategies';

const SIDEBAR_WIDTHS = { '--sidebar-width': '312px', '--sidebar-width-icon': '72px' } as CSSProperties;

const MODEL_TYPING_DEBOUNCE_MS = 500;
const SELECTION_KEY_SEPARATOR = '\n';

const completeSelection = (selection: ProviderSelection | undefined) =>
	selection?.model.trim() ? selection : null;

const selectionKey = (selection: ProviderSelection | null) =>
	selection ? `${selection.connection_id}${SELECTION_KEY_SEPARATOR}${selection.model.trim()}` : '';

function selectionFromKey(key: string): ProviderSelection | null {
	if (!key) return null;
	const [connectionId, model] = key.split(SELECTION_KEY_SEPARATOR);
	return { connection_id: connectionId, model };
}

function withKnownConnections(selections: ProviderSelections, knownConnectionIds: ReadonlySet<string>): ProviderSelections {
	return Object.fromEntries(
		Object.entries(selections).filter(([, selection]) => selection && knownConnectionIds.has(selection.connection_id)),
	);
}

const ingestedIds = (knowledgeBases: KnowledgeBaseInfo[]) =>
	knowledgeBases.filter((knowledgeBase) => knowledgeBase.ingested).map((knowledgeBase) => knowledgeBase.id);

function SideNote({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="side-group">
			<section className="side-card" aria-label={title}>
				<div className="side-card-head">
					<h2 className="side-card-title">{title}</h2>
				</div>
				<p className="side-note">{children}</p>
			</section>
		</div>
	);
}

export function App() {
	const { section, showSection } = useSection();
	const backend = useBackendConnection();
	const parameters = useParameterCatalog();
	const playground = usePlaygroundRun();
	const providers = useProviders();
	const infrastructure = useInfrastructure();
	const { reload: reloadParameters } = parameters;
	const parameterCatalogs = parameters.state.status === 'ready' ? parameters.state.catalogs : null;
	const unavailableStrategies = useMemo(
		() => (parameterCatalogs ? unavailableStrategiesOf(parameterCatalogs) : NO_UNAVAILABLE_STRATEGIES),
		[parameterCatalogs],
	);
	const activeGraphConnectionId =
		infrastructure.state.status === 'ready' ? infrastructure.state.defaults.active.graph_store : undefined;
	const knownGraphConnectionId = useRef(activeGraphConnectionId);
	const [providerSelections, setProviderSelections] = useState<ProviderSelections>({});
	const [hasRestoredSelections, setHasRestoredSelections] = useState(false);
	const knowledgeBaseList = backend.knowledgeBases.status === 'ready' ? backend.knowledgeBases.knowledgeBases : null;
	const settledEmbedding = selectionFromKey(
		useDebouncedValue(selectionKey(completeSelection(providerSelections.embedding)), MODEL_TYPING_DEBOUNCE_MS),
	);
	const indexCatalog = useIndexCatalog(
		knowledgeBaseList?.map((knowledgeBase) => knowledgeBase.id) ?? null,
		settledEmbedding,
	);

	useEffect(() => {
		if (providers.state.status !== 'ready') return;
		const knownConnectionIds = new Set(providers.state.connections.map((connection) => connection.connection_id));
		if (!hasRestoredSelections) {
			setProviderSelections(readStoredSelections(knownConnectionIds));
			setHasRestoredSelections(true);
			return;
		}
		setProviderSelections((currentSelections) => {
			const prunedSelections = withKnownConnections(currentSelections, knownConnectionIds);
			const hasStaleSelection = Object.keys(prunedSelections).length !== Object.keys(currentSelections).length;
			if (!hasStaleSelection) return currentSelections;
			writeStoredSelections(prunedSelections);
			return prunedSelections;
		});
	}, [providers.state, hasRestoredSelections]);

	useEffect(() => {
		if (activeGraphConnectionId === undefined) return;
		const graphChanged =
			knownGraphConnectionId.current !== undefined && knownGraphConnectionId.current !== activeGraphConnectionId;
		knownGraphConnectionId.current = activeGraphConnectionId;
		if (graphChanged) reloadParameters();
	}, [activeGraphConnectionId, reloadParameters]);

	const changeProviderSelections = (selections: ProviderSelections) => {
		setProviderSelections(selections);
		writeStoredSelections(selections);
	};

	const [deselectedKnowledgeBaseIds, setDeselectedKnowledgeBaseIds] = useState<ReadonlySet<string>>(new Set());
	const [selectedStrategies, setSelectedStrategies] = useState<ReadonlySet<StrategyName>>(
		() => new Set(STRATEGIES.map((strategy) => strategy.id)),
	);
	const [chosenIndexIds, setChosenIndexIds] = useState<ReadonlySet<string>>(new Set([DEFAULT_INDEX_ID]));
	const [question, setQuestion] = useState('');
	const [composerError, setComposerError] = useState<string | null>(null);
	const [parameterResetCount, setParameterResetCount] = useState(0);
	const [isSearchOpen, setIsSearchOpen] = useState(false);
	const questionInput = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		setSelectedStrategies((currentStrategies) => {
			const hasUnavailableSelection = [...currentStrategies].some((strategy) => unavailableStrategies.has(strategy));
			if (!hasUnavailableSelection) return currentStrategies;
			return new Set([...currentStrategies].filter((strategy) => !unavailableStrategies.has(strategy)));
		});
	}, [unavailableStrategies]);
	const openSearch = useCallback(() => setIsSearchOpen(true), []);
	useKeyboardShortcuts(openSearch, showSection);

	const selectedKnowledgeBaseIds = ingestedIds(knowledgeBaseList ?? []).filter((id) => !deselectedKnowledgeBaseIds.has(id));
	const indexes = selectableIndexes(indexCatalog.catalog, selectedKnowledgeBaseIds);
	const selectedIndexIds = indexes.map((index) => index.indexId).filter((indexId) => chosenIndexIds.has(indexId));
	const runCount = selectedStrategies.size * selectedIndexIds.length;

	const toggleKnowledgeBase = (knowledgeBaseId: string, isSelected: boolean) => {
		const nextDeselected = new Set(deselectedKnowledgeBaseIds);
		if (isSelected) nextDeselected.delete(knowledgeBaseId);
		else nextDeselected.add(knowledgeBaseId);
		setDeselectedKnowledgeBaseIds(nextDeselected);
	};

	const toggleIndex = (indexId: string, isSelected: boolean) => {
		const nextChosen = new Set(chosenIndexIds);
		if (isSelected) nextChosen.add(indexId);
		else nextChosen.delete(indexId);
		setChosenIndexIds(nextChosen);
	};

	const submitPlaygroundRun = async () => {
		const draft = readBatchRequest(
			{
				query: question,
				strategies: selectedStrategies,
				knowledgeBaseIds: selectedKnowledgeBaseIds,
				indexIds: selectedIndexIds,
				providers: providerSelections,
				unavailableStrategies,
			},
			parameters.parameterOverridesFor,
		);
		if (!draft.ok) {
			setComposerError(draft.message);
			return;
		}
		setComposerError(null);
		const startError = await playground.start(draft.batch, indexDescriptionsFor(indexCatalog.catalog, draft.batch.knowledge_base_ids));
		setComposerError(startError);
	};

	const startNewQuestion = () => {
		playground.clear();
		setQuestion('');
		setComposerError(null);
		showSection('playground');
		window.scrollTo({ top: 0, behavior: scrollBehavior() });
		window.requestAnimationFrame(() => questionInput.current?.focus({ preventScroll: true }));
	};

	const openStoredRun = (record: ExecutionRecord) => {
		const indexDescriptions = indexDescriptionsFor(indexCatalog.catalog, record.summary.knowledge_base_ids);
		if (!playground.showStored(record, indexDescriptions)) return;
		setQuestion(record.summary.question);
		setComposerError(null);
		showSection('playground');
		window.scrollTo({ top: 0, behavior: scrollBehavior() });
	};

	const openExecution = async (executionId: string) => {
		try {
			openStoredRun(await getExecution(executionId));
		} catch (error) {
			showSection('playground');
			setComposerError(messageOf(error, 'Could not open this run.'));
		}
	};

	const toggleStrategy = (strategy: StrategyName, isSelected: boolean) => {
		const nextStrategies = new Set(selectedStrategies);
		if (isSelected) nextStrategies.add(strategy);
		else nextStrategies.delete(strategy);
		setSelectedStrategies(nextStrategies);
	};

	const resetAllParameters = () => {
		parameters.storeOverrides({});
		setParameterResetCount((count) => count + 1);
	};

	const sidebarGroups: Record<AppSection, ReactNode> = {
		playground: (
			<PlaygroundSettings
				knowledgeBases={backend.knowledgeBases}
				selectedKnowledgeBaseIds={new Set(selectedKnowledgeBaseIds)}
				selectedStrategies={selectedStrategies}
				indexes={indexes}
				isIndexCatalogLoaded={indexCatalog.isLoaded}
				selectedIndexIds={new Set(selectedIndexIds)}
				runCount={runCount}
				isStrategyCustomized={(strategy) => Boolean(parameters.overrides[strategy])}
				unavailableStrategies={unavailableStrategies}
				providers={providers.state}
				providerSelections={providerSelections}
				onProviderSelectionsChange={changeProviderSelections}
				onRetryBackend={backend.connect}
				onKnowledgeBaseToggle={toggleKnowledgeBase}
				onStrategiesChange={setSelectedStrategies}
				onIndexToggle={toggleIndex}
				onShowSection={showSection}
			/>
		),
		chunking: (
			<SideNote title="Indexes">
				Each index is the whole knowledge base chunked one way and embedded again. Build a few, then select them in
				Playground or Experiments: every architecture runs once per index.
			</SideNote>
		),
		settings: (
			<ParameterSettings
				catalogs={parameters.state.status === 'ready' ? parameters.state.catalogs : []}
				overrides={parameters.overrides}
				onResetAll={resetAllParameters}
			/>
		),
		history: (
			<SideNote title="Saved runs">
				Every finished comparison and single execution is saved in the active app database. Dataset experiments live
				in Experiments. Open one to see its answers, pipelines and checks again.
			</SideNote>
		),
		providers: (
			<SideNote title="Connections">
				Environment variables add read-only connections when the backend starts. Connections added here keep their
				secrets encrypted in the backend. Pick per-role providers for a run in Playground or Experiments.
			</SideNote>
		),
		infrastructure: (
			<SideNote title="Infrastructure">
				Environment variables add read-only connections when the backend starts. Each kind keeps one active connection:
				switching the vector store re-ingests the knowledge bases, and the graph store is optional.
			</SideNote>
		),
		datasets: (
			<SideNote title="Datasets">
				A dataset is a list of questions with expected answers. Assign it to one or more knowledge bases here or in
				Knowledge bases, then compare architectures on it in Experiments.
			</SideNote>
		),
		experiments: (
			<div className="side-group">
				<section className="side-card" aria-label="Experiments">
					<div className="side-card-head">
						<h2 className="side-card-title">Experiments</h2>
					</div>
					<p className="side-note">
						An experiment runs every question of one dataset on one knowledge base with each selected architecture,
						then scores the answers against the expected ones. Parameters come from Settings.
					</p>
				</section>
				<section className="side-card" aria-labelledby="experiment-providers-title">
					<div className="side-card-head">
						<h2 className="side-card-title" id="experiment-providers-title">
							Providers
						</h2>
						<button type="button" className="side-field-action" onClick={() => showSection('providers')}>
							Manage
						</button>
					</div>
					<ProviderRolePickers
						providers={providers.state}
						selections={providerSelections}
						onSelectionsChange={changeProviderSelections}
					/>
				</section>
			</div>
		),
	};

	return (
		<SidebarProvider style={SIDEBAR_WIDTHS}>
			<AppSidebar section={section} health={backend.health} onSectionChange={showSection} onOpenSearch={openSearch}>
				{sidebarGroups[section]}
			</AppSidebar>
			<SidebarInset className="min-w-0">
				<WorkspaceBar section={section} />
				<div className="workspace">
					<div hidden={section !== 'playground'}>
						<PlaygroundSection
							question={question}
							questionInput={questionInput}
							run={playground.run}
							isRunning={playground.isRunning}
							runCount={runCount}
							composerError={composerError}
							onQuestionChange={setQuestion}
							onSubmit={() => void submitPlaygroundRun()}
							onNewQuestion={startNewQuestion}
							onShowHistory={() => showSection('history')}
						/>
					</div>
					<div hidden={section !== 'chunking'}>
						<ChunkingSection
							knowledgeBases={backend.knowledgeBases}
							catalog={indexCatalog.catalog}
							isCatalogLoaded={indexCatalog.isLoaded}
							providers={providers.state}
							catalogEmbedding={settledEmbedding}
							isVisible={section === 'chunking'}
							onCatalogChange={indexCatalog.refresh}
							onShowDatasets={() => showSection('datasets')}
						/>
					</div>
					<div hidden={section !== 'settings'}>
						<ParametersSection
							state={parameters.state}
							overrides={parameters.overrides}
							resetCount={parameterResetCount}
							onOverridesChange={parameters.storeOverrides}
							onRetry={parameters.reload}
						/>
					</div>
					{section === 'history' && <HistorySection onOpenRun={openStoredRun} onNewQuestion={startNewQuestion} />}
					{section === 'providers' && <ProvidersSection providers={providers} />}
					{section === 'infrastructure' && <InfrastructureSection infrastructure={infrastructure} />}
					{section === 'datasets' && <DatasetsSection knowledgeBases={backend.knowledgeBases} />}
					{section === 'experiments' && (
						<ExperimentsSection
							knowledgeBases={backend.knowledgeBases}
							indexCatalog={indexCatalog.catalog}
							isIndexCatalogLoaded={indexCatalog.isLoaded}
							unavailableStrategies={unavailableStrategies}
							providerSelections={providerSelections}
							parameterOverridesFor={parameters.parameterOverridesFor}
							onShowDatasets={() => showSection('datasets')}
						/>
					)}
				</div>
			</SidebarInset>
			<CommandPalette
				isOpen={isSearchOpen}
				selectedStrategies={selectedStrategies}
				unavailableStrategies={unavailableStrategies}
				onOpenChange={setIsSearchOpen}
				onSectionChange={showSection}
				onStrategyToggle={toggleStrategy}
				onOpenExecution={(executionId) => void openExecution(executionId)}
			/>
		</SidebarProvider>
	);
}
