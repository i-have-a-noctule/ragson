import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Check, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { ProviderRolePickers } from "@/features/providers";
import {
	STRATEGIES,
	STRATEGY_NAMES,
	type StrategyName,
} from "@/features/strategies";
import { messageOf } from "@/shared/api/api-error";
import { formatInt } from "@/shared/lib/format";
import { placeholderKeys } from "@/shared/lib/placeholder-keys";
import { toggled } from "@/shared/lib/set-membership";
import { Alert } from "@/shared/ui/Alert";
import { totalChunksOf } from "../model/run-descriptions";
import { usePlaygroundChoices } from "./usePlaygroundChoices";

const KNOWLEDGE_BASE_SKELETON_ROWS = 1;
const INDEX_SKELETON_ROWS = 1;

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

function CheckRow({
	title,
	meta,
	tooltip,
	checked,
	disabled,
	isLarge,
	onCheckedChange,
}: CheckRowProps) {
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
				<span
					className={isLarge ? "check-row-title is-large" : "check-row-title"}
				>
					{title}
				</span>
				{meta && <span className="check-row-meta">{meta}</span>}
			</span>
		</label>
	);
}

const skeletonRows = (count: number) =>
	placeholderKeys(count).map((placeholderKey) => (
		<span key={placeholderKey} className="skeleton skeleton-option" />
	));

function KnowledgeBaseField() {
	const { knowledgeBases, choices, search, updateSearch } =
		usePlaygroundChoices();
	const selectedKnowledgeBaseIds = new Set(choices.selectedKnowledgeBaseIds);
	const onKnowledgeBaseToggle = (
		knowledgeBaseId: string,
		isSelected: boolean,
	) =>
		updateSearch({
			skippedKnowledgeBases: toggled(
				search.skippedKnowledgeBases ?? [],
				knowledgeBaseId,
				!isSelected,
			),
		});
	const isPlural = (knowledgeBases.data?.length ?? 0) > 1;
	return (
		<fieldset className="side-field" aria-busy={knowledgeBases.isPending}>
			<legend className="side-field-label">
				{isPlural ? "Knowledge bases" : "Knowledge base"}
			</legend>
			{knowledgeBases.isPending && skeletonRows(KNOWLEDGE_BASE_SKELETON_ROWS)}
			{knowledgeBases.isError && (
				<Alert>
					<span>
						{messageOf(knowledgeBases.error, "Could not load knowledge bases.")}
					</span>
					<span>
						Start it from the repository root with <code>make dev-server</code>.
					</span>
					<button
						type="button"
						className="text-btn"
						onClick={() => void knowledgeBases.refetch()}
					>
						Try again
					</button>
				</Alert>
			)}
			{knowledgeBases.data?.length === 0 && (
				<p className="hint">
					No knowledge bases found. Add an OKF bundle under
					KNOWLEDGE_BASES_DIRECTORY in rag-backend.
				</p>
			)}
			{knowledgeBases.data?.map((knowledgeBase) => (
				<CheckRow
					key={knowledgeBase.id}
					isLarge
					title={knowledgeBase.id}
					meta={
						knowledgeBase.ingested
							? `${formatInt(knowledgeBase.chunks)} chunks`
							: "not ingested yet"
					}
					checked={selectedKnowledgeBaseIds.has(knowledgeBase.id)}
					disabled={!knowledgeBase.ingested}
					onCheckedChange={(isSelected) =>
						onKnowledgeBaseToggle(knowledgeBase.id, isSelected)
					}
				/>
			))}
		</fieldset>
	);
}

function StrategyTitle({
	label,
	isCustomized,
}: {
	label: string;
	isCustomized: boolean;
}) {
	if (!isCustomized) return label;
	return (
		<span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
			{label}
			<span className="custom-dot" aria-hidden="true" />
			<span className="sr-only">, custom parameters</span>
		</span>
	);
}

function ArchitectureField() {
	const { choices, strategyParameters, updateSearch } = usePlaygroundChoices();
	const { isStrategyCustomized, unavailableStrategies } = strategyParameters;
	const selectedStrategies = choices.selectedStrategies;
	const onStrategiesChange = (strategies: Iterable<StrategyName>) =>
		updateSearch({ strategies: [...strategies] });
	const availableStrategies = new Set(
		STRATEGY_NAMES.filter((id) => !unavailableStrategies.has(id)),
	);
	const isEverySelected = [...availableStrategies].every((id) =>
		selectedStrategies.has(id),
	);
	return (
		<fieldset className="side-field">
			<legend className="side-field-label">
				Architectures
				<button
					type="button"
					className="side-field-action"
					onClick={() =>
						onStrategiesChange(
							isEverySelected ? new Set() : availableStrategies,
						)
					}
				>
					{isEverySelected ? "Clear" : "Select all"}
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
								`${strategy.label}: ${strategy.pipeline}${isCustomized ? ", custom parameters" : ""}`
							}
							title={
								<StrategyTitle
									label={strategy.shortLabel}
									isCustomized={isCustomized}
								/>
							}
							checked={selectedStrategies.has(strategy.id)}
							onCheckedChange={(isSelected) =>
								onStrategiesChange(
									toggled(selectedStrategies, strategy.id, isSelected),
								)
							}
						/>
					);
				})}
			</div>
			<Link className="side-link" to="/strategies">
				Tune parameters
				<ArrowUpRight aria-hidden="true" />
			</Link>
		</fieldset>
	);
}

function IndexField() {
	const { choices, isIndexCatalogLoaded, search, updateSearch } =
		usePlaygroundChoices();
	const { indexes } = choices;
	const selectedIndexIds = new Set(choices.selectedIndexIds);
	const onIndexToggle = (indexId: string, isSelected: boolean) =>
		updateSearch({
			indexes: toggled(
				search.indexes ?? choices.selectedIndexIds,
				indexId,
				isSelected,
			),
		});
	return (
		<fieldset className="side-field" aria-busy={!isIndexCatalogLoaded}>
			<legend className="side-field-label">
				{indexes.length > 1 ? "Indexes" : "Index"}
			</legend>
			<div className="index-list">
				{!isIndexCatalogLoaded && skeletonRows(INDEX_SKELETON_ROWS)}
				{isIndexCatalogLoaded && indexes.length === 0 && (
					<p className="hint">
						The selected knowledge bases share no ready index. Build one in
						Knowledge bases.
					</p>
				)}
				{indexes.map((index) => (
					<label
						key={index.indexId}
						className="index-card"
						title={index.description}
					>
						<input
							type="checkbox"
							checked={selectedIndexIds.has(index.indexId)}
							onChange={(event) =>
								onIndexToggle(index.indexId, event.target.checked)
							}
						/>
						<span className="check-row-text">
							<span className="check-row-title is-large">{index.indexId}</span>
							<span className="check-row-meta">
								{index.description} · {formatInt(totalChunksOf(index))} chunks
							</span>
						</span>
						<CheckBox />
					</label>
				))}
				<Link className="index-card-new" to="/knowledge-bases">
					<Plus aria-hidden="true" />
					Build another index
				</Link>
			</div>
		</fieldset>
	);
}

export function PlaygroundSettings() {
	const { choices, isIndexCatalogLoaded } = usePlaygroundChoices();
	return (
		<div className="side-group">
			<section className="side-card" aria-labelledby="run-settings-title">
				<div className="side-card-head">
					<h2 className="side-card-title" id="run-settings-title">
						Run settings
					</h2>
					{isIndexCatalogLoaded && (
						<span className="side-card-meta" aria-live="polite">
							{choices.runCount === 1 ? "1 run" : `${choices.runCount} runs`}
						</span>
					)}
				</div>
				<KnowledgeBaseField />
				<ArchitectureField />
				<IndexField />
			</section>
			<section className="side-card" aria-labelledby="run-providers-title">
				<div className="side-card-head">
					<h2 className="side-card-title" id="run-providers-title">
						Providers
					</h2>
					<Link className="side-field-action" to="/providers">
						Manage
					</Link>
				</div>
				<ProviderRolePickers />
			</section>
		</div>
	);
}
