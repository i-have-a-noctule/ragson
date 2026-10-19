import { useRef, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { OptionCheckbox } from '@/components/shared/OptionCheckbox';
import type { ParameterCatalogState } from '@/hooks/schemas';
import { isWithinBounds } from '@/lib/parameterOverrides';
import type {
	ParameterSpec,
	ParameterValue,
	StrategyName,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from '@/lib/schemas';
import { STRATEGIES, strategyInfo } from '@/lib/strategies';

const FLOAT_STEP = 0.05;
const INTEGER_STEP = 1;
const SKELETON_CARD_COUNT = 3;
const PARAMETER_DECIMAL_PLACES = 2;

type FieldReading = { ok: true; value: ParameterValue } | { ok: false; message: string };

type FieldDrafts = Record<string, string | boolean>;

interface ParametersSectionProps {
	state: ParameterCatalogState;
	overrides: StrategyParameterOverrides;
	resetCount: number;
	onOverridesChange: (overrides: StrategyParameterOverrides) => void;
	onRetry: () => void;
}

export const orderedCatalogs = (catalogs: StrategyParameterCatalog[]) =>
	STRATEGIES.flatMap((strategy) => catalogs.find((catalog) => catalog.strategy === strategy.id) ?? []);

export function changedCountLabel(overrides: StrategyParameterOverrides, strategy: StrategyName): string {
	const changedCount = Object.keys(overrides[strategy] ?? {}).length;
	return changedCount ? `${changedCount} changed` : 'Research defaults';
}

const parameterCardId = (strategy: StrategyName) => `parameters-${strategy}`;

const parameterHeadingId = (strategy: StrategyName) => `parameters-${strategy}-title`;

export function jumpToStrategy(strategy: StrategyName, behavior: ScrollBehavior): void {
	document.getElementById(parameterCardId(strategy))?.scrollIntoView({ block: 'start', behavior });
	document.getElementById(parameterHeadingId(strategy))?.focus({ preventScroll: true });
}

function formatParameterValue(spec: ParameterSpec, parameterValue: ParameterValue): string {
	if (typeof parameterValue === 'boolean') return parameterValue ? 'on' : 'off';
	return spec.type === 'integer' ? String(parameterValue) : String(Number(parameterValue.toFixed(PARAMETER_DECIMAL_PLACES)));
}

function describeBounds(spec: ParameterSpec): string {
	const lowerBound = spec.minimum ?? spec.exclusive_minimum;
	if (lowerBound === null || spec.maximum === null) return '';
	const lowerBoundWord = spec.exclusive_minimum !== null ? 'above' : 'from';
	return `${lowerBoundWord} ${lowerBound} to ${spec.maximum}`;
}

function readField(spec: ParameterSpec, draft: string | boolean): FieldReading {
	if (spec.type === 'boolean') return { ok: true, value: Boolean(draft) };
	const typedValue = String(draft).trim() === '' ? Number.NaN : Number(draft);
	if (isWithinBounds(spec, typedValue)) return { ok: true, value: typedValue };
	const wholeNumberNote = spec.type === 'integer' ? 'a whole number ' : 'a number ';
	return { ok: false, message: `Enter ${wholeNumberNote}${describeBounds(spec)}.` };
}

function crossFieldMessage(
	spec: ParameterSpec,
	readings: Map<string, FieldReading>,
	catalog: StrategyParameterCatalog,
): string | null {
	if (!spec.at_least_parameter) return null;
	const ownReading = readings.get(spec.name);
	const floorReading = readings.get(spec.at_least_parameter);
	const floorSpec = catalog.parameters.find((candidate) => candidate.name === spec.at_least_parameter);
	const canCompare = ownReading?.ok && floorReading?.ok && floorSpec;
	if (!canCompare) return null;
	const isBelowFloor = Number(ownReading.value) < Number(floorReading.value);
	return isBelowFloor ? `Must be at least ${floorSpec.title.toLowerCase()} (${floorReading.value}).` : null;
}

function draftsFor(catalog: StrategyParameterCatalog, overrides: StrategyParameterOverrides): FieldDrafts {
	return Object.fromEntries(
		catalog.parameters.map((spec) => {
			const effectiveValue = overrides[catalog.strategy]?.[spec.name] ?? spec.default;
			return [spec.name, typeof effectiveValue === 'boolean' ? effectiveValue : String(effectiveValue)];
		}),
	);
}

function fieldErrors(catalog: StrategyParameterCatalog, readings: Map<string, FieldReading>): Record<string, string> {
	const errors: Record<string, string> = {};
	for (const spec of catalog.parameters) {
		const reading = readings.get(spec.name);
		const message = reading && !reading.ok ? reading.message : crossFieldMessage(spec, readings, catalog);
		if (message) errors[spec.name] = message;
	}
	return errors;
}

function changedValues(catalog: StrategyParameterCatalog, readings: Map<string, FieldReading>): Record<string, ParameterValue> {
	const changed: Record<string, ParameterValue> = {};
	for (const spec of catalog.parameters) {
		const reading = readings.get(spec.name);
		if (reading?.ok && reading.value !== spec.default) changed[spec.name] = reading.value;
	}
	return changed;
}

function withoutStrategy(overrides: StrategyParameterOverrides, strategy: StrategyName): StrategyParameterOverrides {
	const { [strategy]: _removed, ...otherStrategies } = overrides;
	return otherStrategies;
}

interface ParameterFieldProps {
	strategy: StrategyName;
	spec: ParameterSpec;
	draft: string | boolean;
	error: string | undefined;
	isModified: boolean;
	onDraftChange: (draft: string | boolean) => void;
}

function ParameterField({ strategy, spec, draft, error, isModified, onDraftChange }: ParameterFieldProps) {
	const id = `parameter-${strategy}-${spec.name}`;
	const describedBy = `${id}-hint ${id}-error`;
	const bounds = describeBounds(spec);
	const minimum = spec.minimum ?? spec.exclusive_minimum;
	return (
		<div className="parameter-field" data-modified={isModified}>
			{spec.type === 'boolean' ? (
				<OptionCheckbox
					id={id}
					isLight
					className="parameter-toggle"
					title={spec.title}
					checked={Boolean(draft)}
					describedBy={describedBy}
					onCheckedChange={onDraftChange}
				/>
			) : (
				<>
					<label className="field-label" htmlFor={id}>
						{spec.title}
					</label>
					<input
						id={id}
						className="number-input"
						type="number"
						inputMode={spec.type === 'integer' ? 'numeric' : 'decimal'}
						step={spec.type === 'integer' ? INTEGER_STEP : FLOAT_STEP}
						min={minimum ?? undefined}
						max={spec.maximum ?? undefined}
						value={String(draft)}
						aria-describedby={describedBy}
						aria-invalid={error ? true : undefined}
						onChange={(event) => onDraftChange(event.target.value)}
					/>
				</>
			)}
			<p className="parameter-facts">
				<span className="tag">Recommended {spec.recommended_range}</span>
				<span className="tag tag-default">Default {formatParameterValue(spec, spec.default)}</span>
				{bounds && <span className="parameter-bounds">{bounds}</span>}
			</p>
			<p className="hint" id={`${id}-hint`}>
				{spec.description}
			</p>
			<ul className="source-list" aria-label="Sources">
				{spec.sources.map((source) => (
					<li key={source.url}>
						<a className="source-link" href={source.url} target="_blank" rel="noopener noreferrer">
							{source.label}
						</a>
					</li>
				))}
			</ul>
			<p className="field-error" id={`${id}-error`} role="alert">
				{error ?? ''}
			</p>
		</div>
	);
}

interface ParameterCardProps {
	catalog: StrategyParameterCatalog;
	overrides: StrategyParameterOverrides;
	onOverridesChange: (overrides: StrategyParameterOverrides) => void;
}

function ParameterCard({ catalog, overrides, onOverridesChange }: ParameterCardProps) {
	const strategy = strategyInfo(catalog.strategy);
	const [drafts, setDrafts] = useState(() => draftsFor(catalog, overrides));
	const [errors, setErrors] = useState<Record<string, string>>({});
	const heading = useRef<HTMLHeadingElement>(null);
	const isCustomized = Boolean(overrides[catalog.strategy]);
	const titleId = parameterHeadingId(catalog.strategy);

	const editDraft = (name: string, draft: string | boolean) => {
		const nextDrafts = { ...drafts, [name]: draft };
		setDrafts(nextDrafts);
		const readings = new Map(catalog.parameters.map((spec) => [spec.name, readField(spec, nextDrafts[spec.name])]));
		const nextErrors = fieldErrors(catalog, readings);
		setErrors(nextErrors);
		if (Object.keys(nextErrors).length) return;
		const changed = changedValues(catalog, readings);
		const otherStrategies = withoutStrategy(overrides, catalog.strategy);
		onOverridesChange(Object.keys(changed).length ? { ...otherStrategies, [catalog.strategy]: changed } : otherStrategies);
	};

	const reset = () => {
		const remainingOverrides = withoutStrategy(overrides, catalog.strategy);
		onOverridesChange(remainingOverrides);
		setDrafts(draftsFor(catalog, remainingOverrides));
		setErrors({});
		heading.current?.focus();
	};

	return (
		<article className="parameter-card" id={parameterCardId(catalog.strategy)} aria-labelledby={titleId}>
			<header className="parameter-card-head">
				<div className="parameter-card-heading">
					<h2 ref={heading} className="panel-title" id={titleId} tabIndex={-1}>
						{strategy.label}
					</h2>
					<p className="pipeline">{strategy.pipeline}</p>
				</div>
				<span className="tag parameter-status" data-customized={isCustomized}>
					{changedCountLabel(overrides, catalog.strategy)}
				</span>
				<button type="button" className="btn btn-quiet" disabled={!isCustomized} onClick={reset}>
					Reset to defaults
				</button>
			</header>
			<div className="parameter-fields">
				{catalog.parameters.map((spec) => {
					const effectiveValue = overrides[catalog.strategy]?.[spec.name] ?? spec.default;
					return (
						<ParameterField
							key={spec.name}
							strategy={catalog.strategy}
							spec={spec}
							draft={drafts[spec.name]}
							error={errors[spec.name]}
							isModified={effectiveValue !== spec.default}
							onDraftChange={(draft) => editDraft(spec.name, draft)}
						/>
					);
				})}
			</div>
		</article>
	);
}

function CatalogBody({ state, overrides, resetCount, onOverridesChange, onRetry }: ParametersSectionProps) {
	if (state.status === 'loading') {
		return Array.from({ length: SKELETON_CARD_COUNT }, (_, position) => <span key={position} className="skeleton skeleton-node" />);
	}
	if (state.status === 'failed') {
		return (
			<Alert>
				<span>{state.message}</span>
				<span>Runs use the backend defaults until the parameters load.</span>
				<button type="button" className="btn btn-quiet" onClick={onRetry}>
					Try again
				</button>
			</Alert>
		);
	}
	return orderedCatalogs(state.catalogs).map((catalog) => (
		<ParameterCard
			key={`${catalog.strategy}-${resetCount}`}
			catalog={catalog}
			overrides={overrides}
			onOverridesChange={onOverridesChange}
		/>
	));
}

export function ParametersSection(props: ParametersSectionProps) {
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="parameters-title">
				<h1 className="display" id="parameters-title">
					Parameters
				</h1>
				<p className="subhead">
					Hybrid search, a judge and a graph walk need different settings. Tune each architecture on its own; every
					default comes with the guidance it is based on.
				</p>
			</section>
			<div className="parameter-catalog" aria-busy={props.state.status === 'loading'}>
				<CatalogBody {...props} />
			</div>
		</div>
	);
}
