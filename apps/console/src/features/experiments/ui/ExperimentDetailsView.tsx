import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatCost, formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	CheckIcon,
	CpuIcon,
	PencilIcon,
	ScaleIcon,
	ServerIcon,
	TagIcon,
	TrashIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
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
	useDeleteExperiment,
	useRenameExperiment,
} from "../api/experiment-mutations";
import { isExperimentActive } from "../model/experiment-status";
import type { Experiment, ScoringRule } from "../model/experiment-types";
import { modelsUsedRows } from "../model/models-used";
import { storesUsedRows } from "../model/stores-used";
import { FailedRunsAlert } from "./FailedRunsAlert";

function JudgeRecord({
	experiment,
	rule,
}: {
	experiment: Experiment;
	rule: ScoringRule;
}) {
	const { judge } = experiment;
	if (!judge)
		return (
			<p className="hint">
				{rule === "judge"
					? "This experiment does not record its judge. Re-score it to record one."
					: "No judge scored this experiment, so the checks decide every case."}
			</p>
		);
	return (
		<p className="hint">
			<code>{judge.model}</code> · prompt <code>{judge.prompt_version}</code> ·{" "}
			{formatInt(judge.judged_answer_count)} answers judged ·{" "}
			{formatCost(judge.cost_usd)}
		</p>
	);
}

function RenameForm({ experiment }: { experiment: Experiment }) {
	const rename = useRenameExperiment(experiment.experiment_id);
	const [name, setName] = useState(experiment.name);
	const trimmed = name.trim();
	const isUnchanged = trimmed === experiment.name;
	return (
		<form
			className="experiment-rename"
			onSubmit={(event) => {
				event.preventDefault();
				if (trimmed && !isUnchanged) rename.mutate(trimmed);
			}}
		>
			<Label htmlFor="experiment-name" icon={TagIcon}>
				Experiment name
			</Label>
			<div className="run-actions">
				<Input
					id="experiment-name"
					value={name}
					aria-describedby="experiment-name-hint"
					onChange={(event) => setName(event.target.value)}
				/>
				<Button
					type="submit"
					variant="secondary"
					disabled={!trimmed || isUnchanged || rename.isPending}
				>
					<PencilIcon size={14} aria-hidden="true" />
					Rename
				</Button>
			</div>
			<p className="hint" id="experiment-name-hint">
				Names this experiment in the Experiments list and when you compare it
				with another one.
			</p>
			{rename.isSuccess && isUnchanged && (
				<p className="hint" role="status">
					<CheckIcon size={12} aria-hidden="true" /> Saved.
				</p>
			)}
			{rename.isError && (
				<Alert>
					{messageOf(rename.error, "Could not rename the experiment.")}
				</Alert>
			)}
		</form>
	);
}

/** Where the experiment came from and what can change on it: provenance, its name, and Delete. */
export function ExperimentDetailsView({
	experiment,
	rule,
	names,
}: {
	experiment: Experiment;
	rule: ScoringRule;
	names: ReadonlyMap<string, string>;
}) {
	const navigate = useNavigate();
	const remove = useDeleteExperiment();
	const models = modelsUsedRows(experiment.providers_used ?? []);
	const stores = storesUsedRows(experiment.stores_used ?? []);
	const isActive = isExperimentActive(experiment.status);
	return (
		<div className="experiment-details">
			{!isActive && <FailedRunsAlert experiment={experiment} names={names} />}
			<Section icon={TagIcon} title="Rename">
				<RenameForm key={experiment.name} experiment={experiment} />
			</Section>
			<Section icon={ScaleIcon} title="Judge">
				<JudgeRecord experiment={experiment} rule={rule} />
			</Section>
			{models.length > 0 && (
				<Section icon={CpuIcon} title="Models used">
					<Table>
						<caption className="sr-only">Models this experiment used</caption>
						<TableHeader>
							<TableRow>
								<TableHead scope="col">Role</TableHead>
								<TableHead scope="col">Model</TableHead>
								<TableHead scope="col">Connection</TableHead>
								<TableHead scope="col">Source</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{models.map((row) => (
								<TableRow key={`${row.role}|${row.model}|${row.connection}`}>
									<TableHead scope="row">{row.label}</TableHead>
									<TableCell>
										<code>{row.model}</code>
									</TableCell>
									<TableCell>{row.connection}</TableCell>
									<TableCell className="muted">{row.source}</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</Section>
			)}
			{stores.length > 0 && (
				<Section icon={ServerIcon} title="Stores used">
					<Table>
						<caption className="sr-only">Stores this experiment used</caption>
						<TableHeader>
							<TableRow>
								<TableHead scope="col">Kind</TableHead>
								<TableHead scope="col">Store</TableHead>
								<TableHead scope="col">Version</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{stores.map((row) => (
								<TableRow key={row.connectionId}>
									<TableHead scope="row">{row.kindLabel}</TableHead>
									<TableCell>{row.store}</TableCell>
									<TableCell className="muted">
										<code>{row.version}</code>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</Section>
			)}
			<Section icon={TrashIcon} title="Delete">
				<p className="hint">
					{isActive
						? "Wait for the experiment to finish before you delete it."
						: "Deletes the experiment and every stored answer. Its knowledge base and test set stay."}
				</p>
				<div className="run-actions">
					<ConfirmButton
						tone="danger"
						labelIcon={TrashIcon}
						label="Delete experiment"
						confirmLabel="Delete it for good"
						disabled={isActive}
						onConfirm={async () => {
							await remove.mutateAsync(experiment.experiment_id);
							await navigate({ to: "/experiments" });
						}}
					/>
				</div>
				{remove.isError && (
					<Alert>
						{messageOf(remove.error, "Could not delete the experiment.")}
					</Alert>
				)}
			</Section>
		</div>
	);
}
