import {
	Activity,
	ArrowLeftRight,
	Boxes,
	ChevronRight,
	CircleAlert,
	Database,
	type LucideIcon,
	Network,
	Pencil,
	Plus,
} from "lucide-react";

import { StatusBadge } from "@/features/providers";
import { problemOf } from "@/shared/lib/connection-status";
import { formatMs } from "@/shared/lib/format";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Section } from "@/shared/ui/Section";
import { KIND_LABELS } from "../model/infrastructure-catalog";
import {
	connectionAddress,
	EMPTY_KIND_NOTES,
	KIND_CONTENTS,
	SOURCE_LABELS,
	type StorageBay,
} from "../model/infrastructure-inventory";
import type {
	InfrastructureConnectionView,
	InfrastructureKind,
	InfrastructureTypeView,
} from "../model/infrastructure-types";
import { STORAGE_LOGOS } from "../model/storage-logos";
import { useConnectionActions } from "./ConnectionControls";
import { SupportedVersions } from "./SupportedVersions";

export const KIND_ICONS: Record<InfrastructureKind, LucideIcon> = {
	vector_store: Boxes,
	database: Database,
	graph_store: Network,
};

export const kindWithArticle = (kind: InfrastructureKind) =>
	`${kind === "database" ? "an" : "a"} ${KIND_LABELS[kind].toLowerCase()}`;

/** The failed check in one line, its full text on demand, and the fix next to it. */
export function StoreProblem({
	connection,
	onEdit,
}: {
	connection: InfrastructureConnectionView;
	onEdit: (connection: InfrastructureConnectionView) => void;
}) {
	const problem = problemOf(connection.status);
	if (!problem) return null;
	const fullError = connection.status.checks.find(
		(check) => !check.succeeded && check.error,
	)?.error;
	return (
		<div className="store-problem">
			<div className="row-problem">
				<CircleAlert aria-hidden="true" />
				<p>
					<span className="row-problem-text">{problem.summary}</span>
					{connection.editable && (
						<Button
							type="button"
							variant="text"
							onClick={() => onEdit(connection)}
						>
							<Pencil size={14} aria-hidden="true" />
							Edit connection
						</Button>
					)}
				</p>
			</div>
			{problem.hasDetails && fullError && (
				<Collapsible className="store-problem-details">
					<CollapsibleTrigger>Show details</CollapsibleTrigger>
					<CollapsibleContent>
						<pre>{fullError}</pre>
					</CollapsibleContent>
				</Collapsible>
			)}
		</div>
	);
}

function CheckStatus({
	connection,
}: {
	connection: InfrastructureConnectionView;
}) {
	const latency = connection.status.checks[0]?.latency_ms;
	return (
		<span className="store-status">
			<StatusBadge state={connection.status.state} />
			{connection.status.state === "ok" && latency != null && (
				<span className="mc-sub">{formatMs(latency)}</span>
			)}
		</span>
	);
}

interface ActiveStoreProps {
	connection: InfrastructureConnectionView;
	slotTitleId: string;
	canWrite: boolean;
	writeDisabledReason: string;
	onChange: () => void;
	onDetails: () => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
}

function ActiveStore({
	connection,
	slotTitleId,
	canWrite,
	writeDisabledReason,
	onChange,
	onDetails,
	onEdit,
}: ActiveStoreProps) {
	const actions = useConnectionActions(connection.connection_id);
	const isLocked = connection.status.state === "locked";
	return (
		<div className="store-row">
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
			<CheckStatus connection={connection} />
			<div className="store-row-actions">
				<Button
					type="button"
					variant="text"
					aria-describedby={slotTitleId}
					onClick={onChange}
				>
					<ArrowLeftRight size={14} aria-hidden="true" />
					Change
				</Button>
				<IconButton
					icon={Activity}
					label={
						actions.isTesting
							? "Testing connection"
							: canWrite
								? "Test connection"
								: writeDisabledReason
					}
					disabled={!canWrite || actions.isTesting || isLocked}
					aria-busy={actions.isTesting || undefined}
					aria-describedby={slotTitleId}
					onClick={() => void actions.test()}
				/>
				<IconButton
					icon={ChevronRight}
					label="Details"
					aria-describedby={slotTitleId}
					onClick={onDetails}
				/>
			</div>
			<StoreProblem connection={connection} onEdit={onEdit} />
			{actions.error && (
				<div className="row-problem" role="alert">
					<CircleAlert aria-hidden="true" />
					<p>{actions.error}</p>
				</div>
			)}
		</div>
	);
}

interface StorageSlotProps {
	bay: StorageBay;
	infrastructureTypes: InfrastructureTypeView[];
	canWrite: boolean;
	writeDisabledReason: string;
	onChoose: (kind: InfrastructureKind) => void;
	onAdd: (kind: InfrastructureKind) => void;
	onDetails: (connectionId: string) => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
}

export function StorageSlot({
	bay,
	infrastructureTypes,
	canWrite,
	writeDisabledReason,
	onChoose,
	onAdd,
	onDetails,
	onEdit,
}: StorageSlotProps) {
	const { kind, active, standby } = bay;
	const label = KIND_LABELS[kind];
	const titleId = `storage-slot-${kind}`;
	return (
		<Section
			icon={KIND_ICONS[kind]}
			title={label}
			titleId={titleId}
			className="storage-slot"
			aside={
				standby.length > 0 && (
					<span className="mc-sub">
						{standby.length === 1
							? "1 other connection"
							: `${standby.length} other connections`}
					</span>
				)
			}
		>
			<p className="panel-intro">{KIND_CONTENTS[kind]}</p>
			{active ? (
				<ActiveStore
					connection={active}
					slotTitleId={titleId}
					canWrite={canWrite}
					writeDisabledReason={writeDisabledReason}
					onChange={() => onChoose(kind)}
					onDetails={() => onDetails(active.connection_id)}
					onEdit={onEdit}
				/>
			) : (
				<EmptyState
					icon={KIND_ICONS[kind]}
					title={`No ${label.toLowerCase()} is active`}
					action={
						standby.length > 0 ? (
							<Button
								type="button"
								variant="secondary"
								onClick={() => onChoose(kind)}
							>
								<ArrowLeftRight size={14} aria-hidden="true" />
								Choose {kindWithArticle(kind)}
							</Button>
						) : (
							<Button
								type="button"
								variant="secondary"
								disabled={!canWrite}
								title={canWrite ? undefined : writeDisabledReason}
								onClick={() => onAdd(kind)}
							>
								<Plus size={14} aria-hidden="true" />
								Add {kindWithArticle(kind)}
							</Button>
						)
					}
				>
					{EMPTY_KIND_NOTES[kind]}
				</EmptyState>
			)}
			<SupportedVersions
				kind={kind}
				infrastructureTypes={infrastructureTypes}
			/>
		</Section>
	);
}
