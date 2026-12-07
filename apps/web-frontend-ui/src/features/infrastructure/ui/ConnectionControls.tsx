import { Power, Trash2 } from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	useDeleteInfrastructureConnection,
	useTestInfrastructureConnection,
	useUpdateInfrastructureDefaults,
} from "../api/infrastructure-mutations";
import { makeActiveBlockReason } from "../model/infrastructure-inventory";
import type {
	InfrastructureConnectionView,
	InfrastructureKind,
} from "../model/infrastructure-types";

export const REINDEX_NOTE =
	"Knowledge bases will be re-ingested in the new store.";
const REINDEX_STARTED_HINT =
	"Re-ingesting knowledge bases in the background. Check Knowledge bases for progress.";
const ACTIVE_DELETE_REASON = "Activate another connection first";

export function useActiveConnectionChange(kind: InfrastructureKind) {
	const updateDefaults = useUpdateInfrastructureDefaults();
	const [error, setError] = useState<string | null>(null);
	const [hint, setHint] = useState<string | null>(null);

	const apply = async (connectionId: string | null) => {
		setError(null);
		try {
			const change = await updateDefaults.mutateAsync({
				active: { [kind]: connectionId },
			});
			setHint(
				change.vector_store_reindex_started ? REINDEX_STARTED_HINT : null,
			);
		} catch (saveError) {
			setError(
				messageOf(saveError, "The active connection could not be changed."),
			);
		}
	};

	return { apply, isSaving: updateDefaults.isPending, error, hint };
}

export function useConnectionActions(connectionId: string) {
	const testConnection = useTestInfrastructureConnection();
	const removeConnection = useDeleteInfrastructureConnection();
	const [error, setError] = useState<string | null>(null);

	const test = async () => {
		setError(null);
		try {
			await testConnection.mutateAsync(connectionId);
		} catch (testError) {
			setError(messageOf(testError, "The test could not run."));
		}
	};

	const remove = async (onDeleted: () => void) => {
		setError(null);
		try {
			await removeConnection.mutateAsync(connectionId);
			onDeleted();
		} catch (deleteError) {
			setError(messageOf(deleteError, "The connection could not be deleted."));
		}
	};

	return { test, remove, isTesting: testConnection.isPending, error };
}

interface MakeActiveButtonProps {
	connection: InfrastructureConnectionView;
	disabled: boolean;
	title: string | undefined;
	onApply: (connectionId: string) => Promise<void>;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
	variant: "secondary" | "text";
}

// A vector store switch re-ingests every knowledge base, and a database switch offers to copy history first.
export function MakeActiveButton({
	connection,
	disabled,
	title,
	onApply,
	onDatabaseSwitch,
	variant,
}: MakeActiveButtonProps) {
	const blockReason = makeActiveBlockReason(connection.status.state);
	const isDisabled = disabled || blockReason !== null;
	const button =
		connection.kind === "vector_store" ? (
			<ConfirmButton
				labelIcon={Power}
				label="Make active"
				confirmLabel="Re-ingest and switch"
				confirmNote={REINDEX_NOTE}
				variant={variant}
				disabled={isDisabled}
				title={title}
				onConfirm={() => onApply(connection.connection_id)}
			/>
		) : (
			<Button
				type="button"
				variant={variant}
				disabled={isDisabled}
				title={title}
				onClick={() =>
					connection.kind === "database"
						? onDatabaseSwitch(connection)
						: void onApply(connection.connection_id)
				}
			>
				<Power size={14} aria-hidden="true" />
				Make active
			</Button>
		);
	if (!blockReason) return button;
	return (
		<>
			{button}
			<span className="hint">{blockReason}</span>
		</>
	);
}

interface DeleteConnectionButtonProps {
	connection: InfrastructureConnectionView;
	canWrite: boolean;
	writeTitle: string | undefined;
	onConfirm: () => Promise<void>;
}

export function DeleteConnectionButton({
	connection,
	canWrite,
	writeTitle,
	onConfirm,
}: DeleteConnectionButtonProps) {
	return (
		<ConfirmButton
			labelIcon={Trash2}
			label="Delete"
			confirmLabel="Delete for good"
			variant="quiet"
			tone="danger"
			disabled={!canWrite || connection.active}
			title={connection.active ? ACTIVE_DELETE_REASON : writeTitle}
			onConfirm={onConfirm}
		/>
	);
}
