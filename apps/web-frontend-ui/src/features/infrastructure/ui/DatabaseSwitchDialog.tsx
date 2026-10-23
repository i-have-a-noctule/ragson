import { ArrowLeftRight, Check, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { useUpdateInfrastructureDefaults } from "../api/infrastructure-mutations";
import type {
	InfrastructureChange,
	InfrastructureConnectionView,
} from "../model/infrastructure-types";

interface DatabaseSwitchDialogProps {
	target: InfrastructureConnectionView | null;
	currentName: string;
	onClose: () => void;
	onSwitched: (change: InfrastructureChange) => void;
}

function DialogBody({
	target,
	currentName,
	onSwitched,
}: Omit<DatabaseSwitchDialogProps, "onClose" | "target"> & {
	target: InfrastructureConnectionView;
}) {
	const [copiesData, setCopiesData] = useState(false);
	const updateDefaults = useUpdateInfrastructureDefaults();
	const isSwitching = updateDefaults.isPending;
	const [error, setError] = useState<string | null>(null);

	const switchDatabase = async () => {
		setError(null);
		try {
			onSwitched(
				await updateDefaults.mutateAsync({
					active: { database: target.connection_id },
					copyDatabaseData: copiesData,
				}),
			);
		} catch (switchError) {
			setError(messageOf(switchError, "The database could not be switched."));
		}
	};

	return (
		<div className="drawer-body scroll-visible">
			<p className="subhead">
				{currentName} to {target.display_name}
			</p>
			<label className="check-row">
				<input
					type="checkbox"
					checked={copiesData}
					onChange={(event) => setCopiesData(event.target.checked)}
				/>
				<span className="check-box" aria-hidden="true">
					<Check strokeWidth={3} />
				</span>
				<span className="check-row-text">
					<span className="check-row-title is-large">
						Copy run history, datasets and experiments from {currentName}
					</span>
				</span>
			</label>
			<p className="hint">
				Without copying, the new database starts empty. Seed datasets that are
				missing are added from files either way.
			</p>
			{error && <Alert>{error}</Alert>}
			<div className="drawer-actions">
				<Button asChild variant="quiet">
					<DialogPrimitive.Close>Cancel</DialogPrimitive.Close>
				</Button>
				<Button
					type="button"
					variant="primary"
					disabled={isSwitching}
					aria-busy={isSwitching || undefined}
					onClick={() => void switchDatabase()}
				>
					<ArrowLeftRight size={14} aria-hidden="true" />
					{isSwitching ? "Switching" : "Switch database"}
				</Button>
			</div>
		</div>
	);
}

export function DatabaseSwitchDialog({
	target,
	onClose,
	...bodyProps
}: DatabaseSwitchDialogProps) {
	return (
		<DialogPrimitive.Root
			open={target !== null}
			onOpenChange={(isOpen) => !isOpen && onClose()}
		>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="drawer-backdrop" />
				<DialogPrimitive.Content
					className="drawer"
					aria-describedby={undefined}
				>
					<div className="drawer-panel">
						<header className="drawer-head">
							<DialogPrimitive.Title className="drawer-title">
								Switch the app database
							</DialogPrimitive.Title>
							<DialogPrimitive.Close
								className="drawer-close"
								aria-label="Close"
							>
								<X aria-hidden="true" />
							</DialogPrimitive.Close>
						</header>
						{target && (
							<DialogBody
								key={target.connection_id}
								target={target}
								{...bodyProps}
							/>
						)}
					</div>
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
