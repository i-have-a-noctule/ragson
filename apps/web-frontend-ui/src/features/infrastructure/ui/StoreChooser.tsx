import { ChevronRight, CircleAlert, Plus } from "lucide-react";

import { StatusBadge } from "@/features/providers";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { IconButton } from "@/shared/ui/IconButton";
import { KIND_LABELS } from "../model/infrastructure-catalog";
import {
	connectionAddress,
	KIND_CONTENTS,
	SOURCE_LABELS,
	type StorageBay,
} from "../model/infrastructure-inventory";
import type { InfrastructureConnectionView } from "../model/infrastructure-types";
import { STORAGE_LOGOS } from "../model/storage-logos";
import {
	MakeActiveButton,
	useActiveConnectionChange,
} from "./ConnectionControls";
import { kindWithArticle, StoreProblem } from "./StorageSlot";

interface StoreChooserProps {
	bay: StorageBay;
	canWrite: boolean;
	writeDisabledReason: string;
	onAdd: () => void;
	onDetails: (connectionId: string) => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
}

// The active store first, then the standby ones; a vector store switch asks for a second click.
export function StoreChooser({
	bay,
	canWrite,
	writeDisabledReason,
	onAdd,
	onDetails,
	onEdit,
	onDatabaseSwitch,
}: StoreChooserProps) {
	const activeChange = useActiveConnectionChange(bay.kind);
	const writeTitle = canWrite ? undefined : writeDisabledReason;
	const connections = [...(bay.active ? [bay.active] : []), ...bay.standby];
	return (
		<div className="store-chooser">
			<p className="panel-intro">
				{KIND_CONTENTS[bay.kind]} The app uses one{" "}
				{KIND_LABELS[bay.kind].toLowerCase()} at a time.
			</p>
			{connections.length === 0 && (
				<p className="hint">
					No {KIND_LABELS[bay.kind].toLowerCase()} connection yet.
				</p>
			)}
			<ul className="store-choices">
				{connections.map((connection) => (
					<li
						key={connection.connection_id}
						className="store-choice"
						data-active={connection.active || undefined}
					>
						<span className="store-mark">
							<BrandLogo logo={STORAGE_LOGOS[connection.infrastructure_type]} />
						</span>
						<div className="store-row-text">
							<span className="store-row-name">
								<span className="mc-name">{connection.display_name}</span>
								<span className="tag">{SOURCE_LABELS[connection.source]}</span>
							</span>
							<code className="store-row-address">
								{connectionAddress(connection.settings) ??
									connection.type_display_name}
							</code>
						</div>
						<StatusBadge state={connection.status.state} />
						<div className="store-row-actions">
							{connection.active ? (
								<span className="tag tag-active">Active</span>
							) : (
								<MakeActiveButton
									connection={connection}
									disabled={
										!canWrite ||
										activeChange.isSaving ||
										connection.status.state === "locked"
									}
									title={writeTitle}
									onApply={activeChange.apply}
									onDatabaseSwitch={onDatabaseSwitch}
									variant="text"
								/>
							)}
							<IconButton
								icon={ChevronRight}
								label={`Details of ${connection.display_name}`}
								onClick={() => onDetails(connection.connection_id)}
							/>
						</div>
						<StoreProblem connection={connection} onEdit={onEdit} />
					</li>
				))}
			</ul>
			{activeChange.hint && (
				<p className="hint" role="status">
					{activeChange.hint}
				</p>
			)}
			{activeChange.error && (
				<div className="row-problem" role="alert">
					<CircleAlert aria-hidden="true" />
					<p>{activeChange.error}</p>
				</div>
			)}
			<div className="drawer-actions">
				<Button
					type="button"
					variant="secondary"
					disabled={!canWrite}
					title={writeTitle}
					onClick={onAdd}
				>
					<Plus size={14} aria-hidden="true" />
					Add {kindWithArticle(bay.kind)} connection
				</Button>
			</div>
		</div>
	);
}
