import { ArrowUpRight, Check, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Alert } from '@/components/shared/Alert';
import type { KnowledgeBasesState } from '@/hooks/schemas';
import type { ProvidersState } from '@/hooks/useProviders';
import { formatInt } from '@/lib/format';
import type { SelectableIndex } from '@/lib/indexes/schemas';
import type { ProviderSelections } from '@/lib/providers/schemas';
import type { AppSection } from '@/lib/run/schemas';
import type { StrategyName } from '@/lib/schemas';
import { STRATEGIES, type UnavailableStrategies } from '@/lib/strategies';
import { ProviderRolePickers } from '@/components/shared/ProviderRolePickers';

const KNOWLEDGE_BASE_SKELETON_ROWS = 1;
const INDEX_SKELETON_ROWS = 1;

interface PlaygroundSettingsProps {
	knowledgeBases: KnowledgeBasesState;
	selectedKnowledgeBaseIds: ReadonlySet<string>;
	selectedStrategies: ReadonlySet<StrategyName>;
	indexes: SelectableIndex[];
	isIndexCatalogLoaded: boolean;
	selectedIndexIds: ReadonlySet<string>;
	runCount: number;
	isStrategyCustomized: (strategy: StrategyName) => boolean;
	unavailableStrategies: UnavailableStrategies;
	providers: ProvidersState;
	providerSelections: ProviderSelections;
	onProviderSelectionsChange: (selections: ProviderSelections) => void;
	onRetryBackend: () => void;
	onKnowledgeBaseToggle: (knowledgeBaseId: string, isSelected: boolean) => void;
	onStrategiesChange: (strategies: ReadonlySet<StrategyName>) => void;
	onIndexToggle: (indexId: string, isSelected: boolean) => void;
	onShowSection: (section: AppSection) => void;
}

interface CheckRowProps {
	title: ReactNode;
	meta?: ReactNode;
	tooltip?: string;
	checked: boolean;
	disabled?: boolean;
	isLarge?: boolean;
	onCheckedChange: (checked: boolean) => void;
}

function CheckBox() {
	return (
		<span className="check-box" aria-hidden="true">
			<Check strokeWidth={3} />
		</span>
	);
}

function CheckRow({ title, meta, tooltip, checked, disabled, isLarge, onCheckedChange }: CheckRowProps) {
	return (
		<label className="check-row" title={tooltip}>
			<input
				type="checkbox"
				checked={checked}
				disabled={disabled}
				onChange={(event) => onCheckedChange(event.target.checked)}
			/>
			<CheckBox />
			<span className="check-row-text">
				<span className={isLarge ? 'check-row-title is-large' : 'check-row-title'}>{title}</span>
				{meta && <span className="check-row-meta">{meta}</span>}
			</span>
		</label>
	);
}

const skeletonRows = (count: number) =>
	Array.from({ length: count }, (_, position) => <span key={position} className="skeleton skeleton-option" />);

function toggled<T>(selection: ReadonlySet<T>, member: T, isSelected: boolean): Set<T> {
	const nextSelection = new Set(selection);
	if (isSelected) nextSelection.add(member);
	else nextSelection.delete(member);
	return nextSelection;
}

function KnowledgeBaseField({
	knowledgeBases,
	selectedKnowledgeBaseIds,
	onRetryBackend,
	onKnowledgeBaseToggle,
}: Pick<PlaygroundSettingsProps, 'knowledgeBases' | 'selectedKnowledgeBaseIds' | 'onRetryBackend' | 'onKnowledgeBaseToggle'>) {
	const isPlural = knowledgeBases.status === 'ready' && knowledgeBases.knowledgeBases.length > 1;
	return (
		<fieldset className="side-field" aria-busy={knowledgeBases.status === 'loading'}>
			<legend className="side-field-label">{isPlural ? 'Knowledge bases' : 'Knowledge base'}</legend>
			{knowledgeBases.status === 'loading' && skeletonRows(KNOWLEDGE_BASE_SKELETON_ROWS)}
			{knowledgeBases.status === 'failed' && (
				<Alert>
					<span>{knowledgeBases.message}</span>
					<span>
						Start it from rag-backend with <code>uv run uvicorn rag_backend.main:app</code>.
					</span>
					<button type="button" className="text-btn" onClick={onRetryBackend}>
						Try again
					</button>
				</Alert>
			)}
			{knowledgeBases.status === 'ready' && knowledgeBases.knowledgeBases.length === 0 && (
				<p className="hint">No knowledge bases found. Add an OKF bundle under KNOWLEDGE_BASES_DIRECTORY in rag-backend.</p>
			)}
			{knowledgeBases.status === 'ready' &&
				knowledgeBases.knowledgeBases.map((knowledgeBase) => (
					<CheckRow
						key={knowledgeBase.id}
						isLarge
						title={knowledgeBase.id}
						meta={knowledgeBase.ingested ? `${formatInt(knowledgeBase.chunks)} chunks` : 'not ingested yet'}
						checked={selectedKnowledgeBaseIds.has(knowledgeBase.id)}
						disabled={!knowledgeBase.ingested}
						onCheckedChange={(isSelected) => onKnowledgeBaseToggle(knowledgeBase.id, isSelected)}
					/>
				))}
		</fieldset>
	);
}

function StrategyTitle({ label, isCustomized }: { label: string; isCustomized: boolean }) {
	if (!isCustomized) return label;
	return (
		<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
			{label}
			<span className="custom-dot" aria-hidden="true" />
			<span className="sr-only">, custom parameters</span>
		</span>
	);
}

function ArchitectureField({
	selectedStrategies,
	isStrategyCustomized,
	unavailableStrategies,
	onStrategiesChange,
	onShowSection,
}: Pick<
	PlaygroundSettingsProps,
	'selectedStrategies' | 'isStrategyCustomized' | 'unavailableStrategies' | 'onStrategiesChange' | 'onShowSection'
>) {
	const availableStrategies = new Set(
		STRATEGIES.map((strategy) => strategy.id).filter((id) => !unavailableStrategies.has(id)),
	);
	const isEverySelected = [...availableStrategies].every((id) => selectedStrategies.has(id));
	return (
		<fieldset className="side-field">
			<legend className="side-field-label">
				Architectures
				<button
					type="button"
					className="side-field-action"
					onClick={() => onStrategiesChange(isEverySelected ? new Set() : availableStrategies)}
				>
					{isEverySelected ? 'Clear' : 'Select all'}
				</button>
			</legend>
			<div className="check-grid">
				{STRATEGIES.map((strategy) => {
					const isCustomized = isStrategyCustomized(strategy.id);
					const unavailableReason = unavailableStrategies.get(strategy.id);
					return (
						<CheckRow
							key={strategy.id}
							disabled={unavailableReason !== undefined}
							tooltip={
								unavailableReason ??
								`${strategy.label}: ${strategy.pipeline}${isCustomized ? ', custom parameters' : ''}`
							}
							title={<StrategyTitle label={strategy.shortLabel} isCustomized={isCustomized} />}
							checked={selectedStrategies.has(strategy.id)}
							onCheckedChange={(isSelected) => onStrategiesChange(toggled(selectedStrategies, strategy.id, isSelected))}
						/>
					);
				})}
			</div>
			<button type="button" className="side-link" onClick={() => onShowSection('settings')}>
				Tune parameters
				<ArrowUpRight aria-hidden="true" />
			</button>
		</fieldset>
	);
}

function totalChunks(index: SelectableIndex): number {
	return [...index.chunksByKnowledgeBase.values()].reduce((runningTotal, chunks) => runningTotal + chunks, 0);
}

function IndexField({
	indexes,
	isIndexCatalogLoaded,
	selectedIndexIds,
	onIndexToggle,
	onShowSection,
}: Pick<PlaygroundSettingsProps, 'indexes' | 'isIndexCatalogLoaded' | 'selectedIndexIds' | 'onIndexToggle' | 'onShowSection'>) {
	return (
		<fieldset className="side-field" aria-busy={!isIndexCatalogLoaded}>
			<legend className="side-field-label">{indexes.length > 1 ? 'Indexes' : 'Index'}</legend>
			<div className="index-list">
				{!isIndexCatalogLoaded && skeletonRows(INDEX_SKELETON_ROWS)}
				{isIndexCatalogLoaded && indexes.length === 0 && (
					<p className="hint">The selected knowledge bases share no ready index. Build one in Chunking.</p>
				)}
				{indexes.map((index) => (
					<label key={index.indexId} className="index-card" title={index.description}>
						<input
							type="checkbox"
							checked={selectedIndexIds.has(index.indexId)}
							onChange={(event) => onIndexToggle(index.indexId, event.target.checked)}
						/>
						<span className="check-row-text">
							<span className="check-row-title is-large">{index.indexId}</span>
							<span className="check-row-meta">
								{index.description} · {formatInt(totalChunks(index))} chunks
							</span>
						</span>
						<CheckBox />
					</label>
				))}
				<button type="button" className="index-card-new" onClick={() => onShowSection('chunking')}>
					<Plus aria-hidden="true" />
					Build another index
				</button>
			</div>
		</fieldset>
	);
}

export function PlaygroundSettings(props: PlaygroundSettingsProps) {
	return (
		<div className="side-group">
			<section className="side-card" aria-labelledby="run-settings-title">
				<div className="side-card-head">
					<h2 className="side-card-title" id="run-settings-title">
						Run settings
					</h2>
					{props.isIndexCatalogLoaded && (
						<span className="side-card-meta" aria-live="polite">
							{props.runCount === 1 ? '1 run' : `${props.runCount} runs`}
						</span>
					)}
				</div>
				<KnowledgeBaseField {...props} />
				<ArchitectureField {...props} />
				<IndexField {...props} />
			</section>
			<section className="side-card" aria-labelledby="run-providers-title">
				<div className="side-card-head">
					<h2 className="side-card-title" id="run-providers-title">
						Providers
					</h2>
					<button type="button" className="side-field-action" onClick={() => props.onShowSection('providers')}>
						Manage
					</button>
				</div>
				<ProviderRolePickers
					providers={props.providers}
					selections={props.providerSelections}
					onSelectionsChange={props.onProviderSelectionsChange}
				/>
			</section>
		</div>
	);
}
