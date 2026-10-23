import { useRef, useState } from "react";

import { messageOf } from "@/shared/api/api-error";
import { placeholderKeys } from "@/shared/lib/placeholder-keys";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { OptionCheckbox } from "@/shared/ui/OptionCheckbox";
import {
	changedValues,
	describeBounds,
	draftsFor,
	type FieldDraft,
	fieldErrors,
	formatParameterValue,
	lowerBoundOf,
	readFields,
} from "../model/parameter-fields";
import {
	changedCountLabel,
	withoutStrategy,
} from "../model/parameter-overrides";
import { orderedCatalogs, strategyInfo } from "../model/strategy-catalog";
import type {
	ParameterSpec,
	StrategyName,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from "../model/strategy-types";
import { parameterCardId, parameterHeadingId } from "./parameter-anchors";
import { useStrategyParameters } from "./useStrategyParameters";

const FLOAT_STEP = 0.05;
const INTEGER_STEP = 1;
const SKELETON_CARD_COUNT = 3;

interface ParameterFieldProps {
	strategy: StrategyName;
	spec: ParameterSpec;
	draft: FieldDraft;
	error: string | undefined;
	isModified: boolean;
	onDraftChange: (draft: FieldDraft) => void;
}

function ParameterField({
	strategy,
	spec,
	draft,
	error,
	isModified,
	onDraftChange,
}: ParameterFieldProps) {
	const id = `parameter-${strategy}-${spec.name}`;
	const describedBy = `${id}-hint ${id}-error`;
	const bounds = describeBounds(spec);
	const minimum = lowerBoundOf(spec);
	return (
		<div className="parameter-field" data-modified={isModified}>
			{spec.type === "boolean" ? (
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
					<Label htmlFor={id}>{spec.title}</Label>
					<Input
						className="number-input"
						id={id}
						type="number"
						inputMode={spec.type === "integer" ? "numeric" : "decimal"}
						step={spec.type === "integer" ? INTEGER_STEP : FLOAT_STEP}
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
				<span className="tag tag-default">
					Default {formatParameterValue(spec, spec.default)}
				</span>
				{bounds && <span className="parameter-bounds">{bounds}</span>}
			</p>
			<p className="hint" id={`${id}-hint`}>
				{spec.description}
			</p>
			<ul className="source-list" aria-label="Sources">
				{spec.sources.map((source) => (
					<li key={source.url}>
						<a
							className="source-link"
							href={source.url}
							target="_blank"
							rel="noopener noreferrer"
						>
							{source.label}
						</a>
					</li>
				))}
			</ul>
			<p className="field-error" id={`${id}-error`} role="alert">
				{error ?? ""}
			</p>
		</div>
	);
}

interface ParameterCardProps {
	catalog: StrategyParameterCatalog;
	overrides: StrategyParameterOverrides;
	onOverridesChange: (overrides: StrategyParameterOverrides) => void;
}

function ParameterCard({
	catalog,
	overrides,
	onOverridesChange,
}: ParameterCardProps) {
	const strategy = strategyInfo(catalog.strategy);
	const [drafts, setDrafts] = useState(() => draftsFor(catalog, overrides));
	const [errors, setErrors] = useState<Record<string, string>>({});
	const heading = useRef<HTMLHeadingElement>(null);
	const isCustomized = Boolean(overrides[catalog.strategy]);
	const titleId = parameterHeadingId(catalog.strategy);

	const editDraft = (name: string, draft: FieldDraft) => {
		const nextDrafts = { ...drafts, [name]: draft };
		setDrafts(nextDrafts);
		const readings = readFields(catalog, nextDrafts);
		const nextErrors = fieldErrors(catalog, readings);
		setErrors(nextErrors);
		if (Object.keys(nextErrors).length) return;
		const changed = changedValues(catalog, readings);
		const otherStrategies = withoutStrategy(overrides, catalog.strategy);
		onOverridesChange(
			Object.keys(changed).length
				? { ...otherStrategies, [catalog.strategy]: changed }
				: otherStrategies,
		);
	};

	const reset = () => {
		const remainingOverrides = withoutStrategy(overrides, catalog.strategy);
		onOverridesChange(remainingOverrides);
		setDrafts(draftsFor(catalog, remainingOverrides));
		setErrors({});
		heading.current?.focus();
	};

	return (
		<article
			className="parameter-card"
			id={parameterCardId(catalog.strategy)}
			aria-labelledby={titleId}
		>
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
				<Button
					type="button"
					variant="quiet"
					disabled={!isCustomized}
					onClick={reset}
				>
					Reset to defaults
				</Button>
			</header>
			<div className="parameter-fields">
				{catalog.parameters.map((spec) => {
					const effectiveValue =
						overrides[catalog.strategy]?.[spec.name] ?? spec.default;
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

function CatalogBody() {
	const { catalogQuery, overrides, resetGeneration, storeOverrides } =
		useStrategyParameters();
	if (catalogQuery.isPending) {
		return placeholderKeys(SKELETON_CARD_COUNT).map((placeholderKey) => (
			<span key={placeholderKey} className="skeleton skeleton-node" />
		));
	}
	if (catalogQuery.isError) {
		return (
			<Alert>
				<span>
					{messageOf(catalogQuery.error, "Could not load the parameters.")}
				</span>
				<span>Runs use the backend defaults until the parameters load.</span>
				<Button
					type="button"
					variant="quiet"
					onClick={() => void catalogQuery.refetch()}
				>
					Try again
				</Button>
			</Alert>
		);
	}
	return orderedCatalogs(catalogQuery.data).map((catalog) => (
		<ParameterCard
			key={`${catalog.strategy}-${resetGeneration}`}
			catalog={catalog}
			overrides={overrides}
			onOverridesChange={storeOverrides}
		/>
	));
}

export function StrategiesPage() {
	const { catalogQuery } = useStrategyParameters();
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="parameters-title">
				<h1 className="display" id="parameters-title">
					Parameters
				</h1>
				<p className="subhead">
					Hybrid search, a judge and a graph walk need different settings. Tune
					each architecture on its own; every default comes with the guidance it
					is based on.
				</p>
			</section>
			<div className="parameter-catalog" aria-busy={catalogQuery.isPending}>
				<CatalogBody />
			</div>
		</div>
	);
}
