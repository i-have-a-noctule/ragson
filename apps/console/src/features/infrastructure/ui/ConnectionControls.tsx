import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import { PowerIcon, TrashIcon } from "@/shared/ui/icons";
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

export const VECTOR_STORE_SWITCH_NOTE =
	"New indexes go to this store. Existing indexes stay where they are, and experiments can still use them.";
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
			setHint(change.reindex_started ? REINDEX_STARTED_HINT : null);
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
	onApply: (connectionId: string) => Promise<void>;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
	variant: "secondary" | "text";
}

// A vector store switch changes where new indexes go, and a database switch offers to copy history first.
export function MakeActiveButton({
	connection,
	disabled,
	onApply,
	onDatabaseSwitch,
	variant,
}: MakeActiveButtonProps) {
	const blockReason = makeActiveBlockReason(connection.status.state);
	const isDisabled = disabled || blockReason !== null;
	const button =
		connection.kind === "vector_store" ? (
			<ConfirmButton
				labelIcon={PowerIcon}
				label="Make active"
				confirmLabel="Make default for new indexes"
				confirmNote={VECTOR_STORE_SWITCH_NOTE}
				variant={variant}
				disabled={isDisabled}
				onConfirm={() => onApply(connection.connection_id)}
			/>
		) : (
			<Button
				type="button"
				variant={variant}
				disabled={isDisabled}
				onClick={() =>
					connection.kind === "database"
						? onDatabaseSwitch(connection)
						: void onApply(connection.connection_id)
				}
			>
				<PowerIcon size={14} aria-hidden="true" />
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
	onConfirm: () => Promise<void>;
}

export function DeleteConnectionButton({
	connection,
	onConfirm,
}: DeleteConnectionButtonProps) {
	return (
		<ConfirmButton
			labelIcon={TrashIcon}
			label="Delete"
			confirmLabel="Delete for good"
			variant="quiet"
			tone="danger"
			disabled={connection.active}
			title={connection.active ? ACTIVE_DELETE_REASON : undefined}
			onConfirm={onConfirm}
		/>
	);
}
