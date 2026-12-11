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
import {
	ActivityIcon,
	AlertIcon,
	ArrowLeftRightIcon,
	ArrowRightIcon,
	BoxesIcon,
	ChevronRightIcon,
	DatabaseIcon,
	type IconComponent,
	NetworkIcon,
	PencilIcon,
	PlusIcon,
	TextSearchIcon,
} from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import { KIND_LABELS } from "../model/infrastructure-catalog";
import {
	connectionAddress,
	EMPTY_KIND_NOTES,
	KIND_CONTENTS,
	otherConnectionsLabel,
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

export const KIND_ICONS: Record<InfrastructureKind, IconComponent> = {
	vector_store: BoxesIcon,
	database: DatabaseIcon,
	graph_store: NetworkIcon,
	lexical_store: TextSearchIcon,
};

export const kindWithArticle = (kind: InfrastructureKind) =>
	`${kind === "database" ? "an" : "a"} ${KIND_LABELS[kind].toLowerCase()}`;

/** The failed check in one line, its full text on demand, and the fix next to it. */
export function StoreProblem({
	connection,
	onEdit,
	onDetails,
}: {
	connection: InfrastructureConnectionView;
	onEdit: (connection: InfrastructureConnectionView) => void;
	onDetails?: () => void;
}) {
	const problem = problemOf(connection.status);
	if (!problem) return null;
	const fullError = connection.status.checks.find(
		(check) => !check.succeeded && check.error,
	)?.error;
	return (
		<div className="store-problem">
			<div className="row-problem">
				<AlertIcon aria-hidden="true" />
				<p>
					<span className="row-problem-text">{problem.summary}</span>
					{connection.editable && (
						<Button
							type="button"
							variant="text"
							onClick={() => onEdit(connection)}
						>
							<PencilIcon size={14} aria-hidden="true" />
							Edit connection
						</Button>
					)}
					{!connection.editable && onDetails && (
						<Button type="button" variant="text" onClick={onDetails}>
							View details
							<ArrowRightIcon size={14} aria-hidden="true" />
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
	onChange: () => void;
	onDetails: () => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
}

function ActiveStore({
	connection,
	slotTitleId,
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
					<ArrowLeftRightIcon size={14} aria-hidden="true" />
					Change
				</Button>
				<IconButton
					icon={ActivityIcon}
					label={actions.isTesting ? "Testing connection" : "Test connection"}
					disabled={actions.isTesting || isLocked}
					aria-busy={actions.isTesting || undefined}
					aria-describedby={slotTitleId}
					onClick={() => void actions.test()}
				/>
				<IconButton
					icon={ChevronRightIcon}
					label="Details"
					aria-describedby={slotTitleId}
					onClick={onDetails}
				/>
			</div>
			<StoreProblem connection={connection} onEdit={onEdit} />
			{actions.error && (
				<div className="row-problem" role="alert">
					<AlertIcon aria-hidden="true" />
					<p>{actions.error}</p>
				</div>
			)}
		</div>
	);
}

function StandbyProblem({
	connection,
	onDetails,
	onEdit,
}: {
	connection: InfrastructureConnectionView;
	onDetails: () => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
}) {
	return (
		<div className="standby-problem">
			<span className="mc-sub">
				<span className="mc-name">{connection.display_name}</span> is not active
				and its last test failed.
			</span>
			<StoreProblem
				connection={connection}
				onEdit={onEdit}
				onDetails={onDetails}
			/>
		</div>
	);
}

interface StorageSlotProps {
	bay: StorageBay;
	infrastructureTypes: InfrastructureTypeView[];
	onChoose: (kind: InfrastructureKind) => void;
	onAdd: (kind: InfrastructureKind) => void;
	onDetails: (connectionId: string) => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
}

export function StorageSlot({
	bay,
	infrastructureTypes,
	onChoose,
	onAdd,
	onDetails,
	onEdit,
}: StorageSlotProps) {
	const { kind, active, standby, standbyProblems } = bay;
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
					<Button
						type="button"
						variant="text"
						aria-describedby={titleId}
						onClick={() => onChoose(kind)}
					>
						{standbyProblems.length > 0 && (
							<span
								className="status-light"
								data-state="failing"
								aria-hidden="true"
							/>
						)}
						{otherConnectionsLabel(standby.length, standbyProblems.length)}
						<ArrowRightIcon size={14} aria-hidden="true" />
					</Button>
				)
			}
		>
			<p className="panel-intro">{KIND_CONTENTS[kind]}</p>
			{active ? (
				<ActiveStore
					connection={active}
					slotTitleId={titleId}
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
								<ArrowLeftRightIcon size={14} aria-hidden="true" />
								Choose {kindWithArticle(kind)}
							</Button>
						) : (
							<Button
								type="button"
								variant="secondary"
								onClick={() => onAdd(kind)}
							>
								<PlusIcon size={14} aria-hidden="true" />
								Add {kindWithArticle(kind)}
							</Button>
						)
					}
				>
					{EMPTY_KIND_NOTES[kind]}
				</EmptyState>
			)}
			{standbyProblems.map((connection) => (
				<StandbyProblem
					key={connection.connection_id}
					connection={connection}
					onEdit={onEdit}
					onDetails={() => onDetails(connection.connection_id)}
				/>
			))}
			<SupportedVersions
				kind={kind}
				infrastructureTypes={infrastructureTypes}
			/>
		</Section>
	);
}
