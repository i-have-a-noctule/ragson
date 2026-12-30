import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import {
	indexesOfEveryEmbeddingModelQueryOptions,
	useIndexOptionCatalog,
} from "@/features/knowledge-bases";
import {
	enrichmentCatalogQueryOptions,
	type StrategyDirectory,
	strategyLabelOf,
	useStrategyDirectory,
} from "@/features/strategies";
import { messageOf } from "@/shared/api/api-error";
import {
	formatInt,
	formatSeconds,
	MILLISECONDS_PER_SECOND,
} from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { FlaskIcon, RotateCcwIcon, UsersIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { Section } from "@/shared/ui/Section";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/shared/ui/table";
import {
	changedCountsOf,
	contenderSetupGroups,
	type SetupGroup,
} from "../model/contender-setup";
import { evaluatorsOf } from "../model/custom-metrics";
import type { Experiment } from "../model/experiment-types";
import { describeScoring } from "../model/scoring-switches";
import { ContenderPipelineReadout } from "./ContenderPipelineReadout";

const DECISION_ROLE = "decision";

function SharedSetup({
	experiment,
	knowledgeBaseName,
	names,
}: {
	experiment: Experiment;
	knowledgeBaseName: string;
	names: ReadonlyMap<string, string>;
}) {
	const tuning = experiment.execution_tuning;
	const evaluators = evaluatorsOf(experiment);
	const judgeModel =
		experiment.judge?.model ??
		experiment.providers_used?.find(
			(provenance) => provenance.role === DECISION_ROLE,
		)?.model;
	return (
		<Section
			icon={FlaskIcon}
			title="Shared by every contender"
			titleId="experiment-shared-setup-title"
		>
			<dl className="knowledge-base-facts">
				<dt>Knowledge base</dt>
				<dd>{knowledgeBaseName}</dd>
				<dt>Test set</dt>
				<dd>{experiment.testset_name}</dd>
				<dt>Baseline</dt>
				<dd>{names.get(experiment.baseline_contender_id)}</dd>
				<dt>Scoring</dt>
				<dd>{describeScoring(experiment.scoring)}</dd>
				{experiment.scoring.judge && judgeModel && (
					<>
						<dt>Judge</dt>
						<dd>
							<code>{judgeModel}</code>
						</dd>
					</>
				)}
				{evaluators.length > 0 && (
					<>
						<dt>Your metrics</dt>
						<dd>
							{evaluators.map((evaluator) => (
								<span key={evaluator.evaluator_id} className="setup-evaluator">
									{evaluator.name} <code>{evaluator.version}</code>
								</span>
							))}
						</dd>
					</>
				)}
				<dt>Parallel runs</dt>
				<dd className="mc-mono">{formatInt(tuning.max_concurrent_runs)}</dd>
				<dt>Request timeout</dt>
				<dd className="mc-mono">
					{formatSeconds(
						tuning.request_timeout_seconds * MILLISECONDS_PER_SECOND,
					)}
				</dd>
				<dt>Attempts per model call</dt>
				<dd className="mc-mono">{formatInt(tuning.provider_max_attempts)}</dd>
				<dt>Random seed</dt>
				<dd className="mc-mono">{tuning.random_seed}</dd>
			</dl>
		</Section>
	);
}

function SetupTable({
	experiment,
	groups,
	names,
}: {
	experiment: Experiment;
	groups: readonly SetupGroup[];
	names: ReadonlyMap<string, string>;
}) {
	const { contenders } = experiment;
	const changedCounts = changedCountsOf(groups);
	const columnCount = contenders.length + 1;
	return (
		<Table containerClassName="table-scroll-capped" className="setup-table">
			<caption className="sr-only">The setup of each contender</caption>
			<TableHeader>
				<TableRow>
					<TableHead scope="col" className="sticky-col">
						Setting
					</TableHead>
					{contenders.map((contender, position) => (
						<TableHead key={contender.contender_id} scope="col">
							<span className="setup-contender-head">
								{names.get(contender.contender_id)}
								{contender.contender_id === experiment.baseline_contender_id ? (
									<span className="tag">Baseline</span>
								) : (
									(changedCounts[position] ?? 0) > 0 && (
										<span className="tag tag-changed">
											{changedCounts[position]} changed
										</span>
									)
								)}
							</span>
						</TableHead>
					))}
				</TableRow>
			</TableHeader>
			<TableBody>
				{groups.map((group) => (
					<Fragment key={group.id}>
						<TableRow className="setup-group-row">
							<TableHead scope="colgroup" colSpan={columnCount}>
								{group.label}
							</TableHead>
						</TableRow>
						{group.rows.map((row) => (
							<TableRow key={`${group.id}-${row.id}`}>
								<TableHead scope="row" className="sticky-col">
									{row.label}
								</TableHead>
								{row.cells.map((cell, position) => (
									<TableCell
										key={contenders[position]?.contender_id}
										className="setup-cell mc-mono"
										data-tone={cell.tone}
									>
										{cell.text}
									</TableCell>
								))}
							</TableRow>
						))}
					</Fragment>
				))}
			</TableBody>
		</Table>
	);
}

function ContenderPipelines({
	experiment,
	groups,
	names,
	directory,
}: {
	experiment: Experiment;
	groups: readonly SetupGroup[];
	names: ReadonlyMap<string, string>;
	directory: StrategyDirectory;
}) {
	const [openContenderId, setOpenContenderId] = useState<string | null>(
		experiment.baseline_contender_id,
	);
	const changedCounts = changedCountsOf(groups);
	return (
		<ul className="contender-list">
			{experiment.contenders.map((contender, position) => (
				<ContenderPipelineReadout
					key={contender.contender_id}
					contender={contender}
					position={position}
					name={names.get(contender.contender_id) ?? contender.contender_id}
					architecture={strategyLabelOf(directory, contender.strategy)}
					catalog={directory.get(contender.strategy)}
					groups={groups}
					isBaseline={
						contender.contender_id === experiment.baseline_contender_id
					}
					changedCount={changedCounts[position] ?? 0}
					isOpen={openContenderId === contender.contender_id}
					onOpenChange={(isOpen) =>
						setOpenContenderId(isOpen ? contender.contender_id : null)
					}
				/>
			))}
		</ul>
	);
}

interface SetupViewProps {
	experiment: Experiment;
	knowledgeBaseName: string;
	names: ReadonlyMap<string, string>;
}

/** What each contender ran with: its pipeline one at a time, then every contender side by side. Violet marks a change from the baseline. */
export function SetupView({
	experiment,
	knowledgeBaseName,
	names,
}: SetupViewProps) {
	const directory = useStrategyDirectory();
	const enrichmentQuery = useQuery(enrichmentCatalogQueryOptions());
	const optionCatalog = useIndexOptionCatalog().data;
	const indexesQuery = useQuery(
		indexesOfEveryEmbeddingModelQueryOptions(experiment.knowledge_base_id),
	);
	const isPending = enrichmentQuery.isPending || indexesQuery.isPending;
	const failedQuery = [indexesQuery, enrichmentQuery].find(
		(query) => query.isError,
	);
	const groups = contenderSetupGroups({
		contenders: experiment.contenders,
		baselineContenderId: experiment.baseline_contender_id,
		enrichmentCatalog: enrichmentQuery.data ?? [],
		indexes: indexesQuery.data ?? [],
		directory,
		optionCatalog,
	});
	return (
		<div className="experiment-details">
			<SharedSetup
				experiment={experiment}
				knowledgeBaseName={knowledgeBaseName}
				names={names}
			/>
			<Section
				icon={UsersIcon}
				title="Contenders"
				titleId="experiment-contender-setup-title"
				aside={
					<span className="mc-sub">
						Open a contender to read its pipeline. Violet marks a setting that
						differs from the baseline. Indexes show as they are now in the
						knowledge base.
					</span>
				}
			>
				{failedQuery?.error ? (
					<Alert>
						<span>
							{messageOf(
								failedQuery.error,
								"Could not load the contender setup.",
							)}
						</span>
						<Button
							type="button"
							variant="quiet"
							onClick={() => void failedQuery.refetch()}
						>
							<RotateCcwIcon size={14} aria-hidden="true" />
							Try again
						</Button>
					</Alert>
				) : isPending ? (
					<Loader size="block" label="Loading the contender setup" />
				) : (
					<>
						<ContenderPipelines
							experiment={experiment}
							groups={groups}
							names={names}
							directory={directory}
						/>
						<SetupTable experiment={experiment} names={names} groups={groups} />
					</>
				)}
			</Section>
		</div>
	);
}
