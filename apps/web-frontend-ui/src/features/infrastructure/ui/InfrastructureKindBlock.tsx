import { Plus } from "lucide-react";
import { useState } from "react";
import { StatusBadge } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { useUpdateInfrastructureDefaults } from "../api/infrastructure-mutations";
import {
	activeConnectionOf,
	DEFAULT_SOURCE_LABELS,
	describeCopy,
	KIND_LABELS,
	selectableConnectionsFor,
} from "../model/infrastructure-catalog";
import type {
	DatabaseCopyStatus,
	InfrastructureConnectionView,
	InfrastructureDefaultsView,
	InfrastructureKind,
} from "../model/infrastructure-types";

const REINDEX_NOTE = "Knowledge bases will be re-ingested in the new store.";
const DATABASE_RESET_NOTE =
	"Run history is not copied to the default app database.";
const REINDEX_STARTED_HINT =
	"Re-ingesting knowledge bases in the background. Check Knowledge bases for progress.";
const GRAPH_DISABLED_NOTE =
	"Not configured. The knowledge graph strategy and agentic link following are disabled until a Neo4j connection is added.";

interface InfrastructureKindBlockProps {
	kind: InfrastructureKind;
	connections: InfrastructureConnectionView[];
	defaults: InfrastructureDefaultsView;
	databaseCopy: DatabaseCopyStatus | null;
	canWrite: boolean;
	writeDisabledReason: string;
	onAdd: (kind: InfrastructureKind) => void;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
}

const RESET_CONFIRMATIONS: Partial<Record<InfrastructureKind, string>> = {
	vector_store: REINDEX_NOTE,
	database: DATABASE_RESET_NOTE,
};

export function InfrastructureKindBlock({
	kind,
	connections,
	defaults,
	databaseCopy,
	canWrite,
	writeDisabledReason,
	onAdd,
	onDatabaseSwitch,
}: InfrastructureKindBlockProps) {
	const updateDefaults = useUpdateInfrastructureDefaults();
	const activeConnection = activeConnectionOf(connections, kind);
	const selectableConnections = selectableConnectionsFor(connections, kind);
	const [chosenConnectionId, setChosenConnectionId] = useState("");
	const isSaving = updateDefaults.isPending;
	const [error, setError] = useState<string | null>(null);
	const [hint, setHint] = useState<string | null>(null);
	const chosenConnection = selectableConnections.find(
		(connection) => connection.connection_id === chosenConnectionId,
	);
	const writeTitle = canWrite ? undefined : writeDisabledReason;
	const titleId = `infrastructure-kind-${kind}`;

	const applyDefault = async (connectionId: string | null) => {
		setError(null);
		try {
			const change = await updateDefaults.mutateAsync({
				active: { [kind]: connectionId },
			});
			setHint(
				change.vector_store_reindex_started ? REINDEX_STARTED_HINT : null,
			);
			setChosenConnectionId("");
		} catch (saveError) {
			setError(
				messageOf(saveError, "The active connection could not be changed."),
			);
		}
	};

	const makeActive = () => {
		if (!chosenConnection) return;
		if (kind === "database") {
			onDatabaseSwitch(chosenConnection);
			return;
		}
		void applyDefault(chosenConnection.connection_id);
	};

	const resetNote = RESET_CONFIRMATIONS[kind];

	return (
		<section className="block" aria-labelledby={titleId}>
			<div className="connections-head">
				<div className="block-head">
					<h2 className="panel-title" id={titleId}>
						{KIND_LABELS[kind]}
					</h2>
					{activeConnection ? (
						<p className="hint">
							Active: {activeConnection.display_name} ·{" "}
							{DEFAULT_SOURCE_LABELS[defaults.sources[kind]]}
						</p>
					) : (
						<p className="hint">{GRAPH_DISABLED_NOTE}</p>
					)}
				</div>
				<button
					type="button"
					className="btn btn-link"
					disabled={!canWrite}
					title={writeTitle}
					onClick={() => onAdd(kind)}
				>
					<Plus size={14} aria-hidden="true" />
					Add connection
				</button>
			</div>
			{activeConnection && (
				<div className="tags">
					<StatusBadge state={activeConnection.status.state} />
					{kind === "database" && databaseCopy && (
						<span className="hint">{describeCopy(databaseCopy)}</span>
					)}
				</div>
			)}
			{selectableConnections.length > 0 && (
				<div className="history-toolbar">
					<label className="sr-only" htmlFor={`${titleId}-select`}>
						Another {KIND_LABELS[kind].toLowerCase()} connection
					</label>
					<select
						id={`${titleId}-select`}
						className="select-input"
						value={chosenConnectionId}
						disabled={!canWrite || isSaving}
						onChange={(event) => setChosenConnectionId(event.target.value)}
					>
						<option value="">Select another connection</option>
						{selectableConnections.map((connection) => (
							<option
								key={connection.connection_id}
								value={connection.connection_id}
							>
								{connection.display_name}
							</option>
						))}
					</select>
					{kind === "vector_store" ? (
						<ConfirmButton
							label="Make active"
							confirmLabel="Re-ingest and switch"
							confirmNote={REINDEX_NOTE}
							disabled={!canWrite || isSaving || !chosenConnection}
							title={writeTitle}
							onConfirm={() =>
								applyDefault(chosenConnection?.connection_id ?? null)
							}
						/>
					) : (
						<button
							type="button"
							className="btn btn-quiet"
							disabled={!canWrite || isSaving || !chosenConnection}
							title={writeTitle}
							aria-busy={isSaving || undefined}
							onClick={makeActive}
						>
							Make active
						</button>
					)}
				</div>
			)}
			{defaults.sources[kind] === "user" &&
				(resetNote ? (
					<ConfirmButton
						label="Use environment default"
						confirmLabel="Switch back"
						confirmNote={resetNote}
						className="text-btn"
						disabled={!canWrite || isSaving}
						title={writeTitle}
						onConfirm={() => applyDefault(null)}
					/>
				) : (
					<button
						type="button"
						className="text-btn"
						disabled={!canWrite || isSaving}
						title={writeTitle}
						onClick={() => void applyDefault(null)}
					>
						Use environment default
					</button>
				))}
			{hint && <p className="hint">{hint}</p>}
			{error && <Alert>{error}</Alert>}
		</section>
	);
}
