import type { InfrastructureState } from "../api/infrastructure-queries";
import { activeConnectionOf } from "../model/infrastructure-catalog";
import type { InfrastructureConnectionView } from "../model/infrastructure-types";
import { DatabaseSwitchDialog } from "./DatabaseSwitchDialog";

type ReadyInfrastructureState = Extract<
	InfrastructureState,
	{ status: "ready" }
>;

/** The level 3 database switch confirm of a Storage screen. */
export function DatabaseSwitchDrawer({
	state,
	target,
	onClose,
}: {
	state: ReadyInfrastructureState;
	target: InfrastructureConnectionView | null;
	onClose: () => void;
}) {
	const currentDatabase = activeConnectionOf(state.connections, "database");
	return (
		<DatabaseSwitchDialog
			target={target}
			currentName={currentDatabase?.display_name ?? "the current database"}
			onClose={onClose}
			onSwitched={onClose}
		/>
	);
}
