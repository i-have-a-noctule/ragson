import { Boxes, Database, type LucideIcon, Network, Plus } from "lucide-react";
import { StatusBadge, StatusLight } from "@/features/providers";
import { formatMs } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { Panel } from "@/shared/ui/Panel";
import { KIND_LABELS } from "../model/infrastructure-catalog";
import {
	connectionAddress,
	SOURCE_LABELS,
	type StoragePanel,
} from "../model/infrastructure-inventory";
import type {
	InfrastructureConnectionView,
	InfrastructureKind,
	InfrastructureTypeView,
} from "../model/infrastructure-types";
import { STORAGE_LOGOS } from "../model/storage-logos";
import {
	DeleteConnectionButton,
	MakeActiveButton,
	useActiveConnectionChange,
	useConnectionActions,
} from "./ConnectionControls";

const KIND_ICONS: Record<InfrastructureKind, LucideIcon> = {
	vector_store: Boxes,
	database: Database,
	graph_store: Network,
};

const EMPTY_KIND_NOTES: Record<InfrastructureKind, string> = {
	vector_store:
		"Knowledge bases cannot be indexed until a vector store is set.",
	database: "Runs, datasets and experiments cannot be saved until this is set.",
	graph_store:
		"The knowledge graph strategy and agentic link following stay off until this is set.",
};

interface ConnectionPanelProps {
	connection: InfrastructureConnectionView;
	isSelected: boolean;
	canWrite: boolean;
	writeDisabledReason: string;
	onSelect: (connectionId: string) => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
	onDeleted: () => void;
}

function CheckOutcome({
	connection,
}: {
	connection: InfrastructureConnectionView;
}) {
	const [check] = connection.status.checks;
	if (check?.error)
		return (
			<Alert announces={false}>
				<StatusBadge state={connection.status.state} />
				<span>{check.error}</span>
			</Alert>
		);
	if (connection.status.state === "ok" && check?.latency_ms != null)
		return (
			<span className="mc-sub">Reachable in {formatMs(check.latency_ms)}</span>
		);
	return <StatusBadge state={connection.status.state} />;
}

function ConnectionPanel({
	connection,
	isSelected,
	canWrite,
	writeDisabledReason,
	onSelect,
	onEdit,
	onDatabaseSwitch,
	onDeleted,
}: ConnectionPanelProps) {
	const actions = useConnectionActions(connection.connection_id);
	const activeChange = useActiveConnectionChange(connection.kind);
	const writeTitle = canWrite ? undefined : writeDisabledReason;
	const isLocked = connection.status.state === "locked";
	const address = connectionAddress(connection.settings);
	const titleId = `storage-${connection.connection_id}`;
	const error = actions.error ?? activeChange.error;

	return (
		<Panel
			icon={KIND_ICONS[connection.kind]}
			title={
				<>
					<BrandLogo logo={STORAGE_LOGOS[connection.infrastructure_type]} />
					<span className="storage-panel-name">{connection.display_name}</span>
				</>
			}
			titleId={titleId}
			span={3}
			aside={<StatusLight state={connection.status.state} />}
			className={
				isSelected ? "storage-panel storage-panel-selected" : "storage-panel"
			}
		>
			<span className="mc-sub">
				{KIND_LABELS[connection.kind]} · {SOURCE_LABELS[connection.source]}
			</span>
			<div className="storage-panel-address">
				<code>{address ?? connection.type_display_name}</code>
				{connection.active && (
					<span className="index-chip" data-tone="active">
						Active
					</span>
				)}
			</div>
			<CheckOutcome connection={connection} />
			{activeChange.hint && (
				<p className="hint" role="status">
					{activeChange.hint}
				</p>
			)}
			{error && <Alert>{error}</Alert>}
			<div className="storage-panel-actions">
				<Button
					type="button"
					variant="quiet"
					disabled={!canWrite || actions.isTesting || isLocked}
					title={writeTitle}
					aria-busy={actions.isTesting || undefined}
					onClick={() => void actions.test()}
				>
					{actions.isTesting ? "Testing" : "Test"}
				</Button>
				{!connection.active && (
					<MakeActiveButton
						connection={connection}
						disabled={!canWrite || activeChange.isSaving || isLocked}
						title={writeTitle}
						onApply={activeChange.apply}
						onDatabaseSwitch={onDatabaseSwitch}
					/>
				)}
				{connection.editable && (
					<>
						<Button
							type="button"
							variant="text"
							disabled={!canWrite}
							title={writeTitle}
							onClick={() => onEdit(connection)}
						>
							Edit
						</Button>
						<DeleteConnectionButton
							connection={connection}
							canWrite={canWrite}
							writeTitle={writeTitle}
							onConfirm={() => actions.remove(onDeleted)}
						/>
					</>
				)}
				<Button
					type="button"
					variant="link"
					aria-pressed={isSelected}
					aria-describedby={titleId}
					onClick={() => onSelect(connection.connection_id)}
				>
					Details
				</Button>
			</div>
		</Panel>
	);
}

interface UnconfiguredPanelProps {
	infrastructureType: InfrastructureTypeView;
	isKindEmpty: boolean;
	canWrite: boolean;
	writeDisabledReason: string;
	onAdd: (infrastructureType: InfrastructureTypeView) => void;
}

function UnconfiguredPanel({
	infrastructureType,
	isKindEmpty,
	canWrite,
	writeDisabledReason,
	onAdd,
}: UnconfiguredPanelProps) {
	return (
		<Panel
			icon={KIND_ICONS[infrastructureType.kind]}
			title={
				<>
					<BrandLogo
						logo={STORAGE_LOGOS[infrastructureType.infrastructure_type]}
					/>
					<span className="storage-panel-name">
						{infrastructureType.display_name}
					</span>
				</>
			}
			span={3}
			aside={<span className="status-light" aria-hidden="true" />}
			className="storage-panel"
		>
			<span className="mc-sub">{KIND_LABELS[infrastructureType.kind]}</span>
			{isKindEmpty && (
				<p className="hint">{EMPTY_KIND_NOTES[infrastructureType.kind]}</p>
			)}
			<div className="storage-panel-unconfigured">
				<span className="muted">Not configured</span>
				<Button
					type="button"
					variant="quiet"
					disabled={!canWrite}
					title={canWrite ? undefined : writeDisabledReason}
					onClick={() => onAdd(infrastructureType)}
				>
					<Plus size={14} aria-hidden="true" />
					Configure
				</Button>
			</div>
		</Panel>
	);
}

interface StoragePanelsProps {
	panels: StoragePanel[];
	selectedConnectionId: string | null;
	canWrite: boolean;
	writeDisabledReason: string;
	onSelect: (connectionId: string) => void;
	onAdd: (infrastructureType: InfrastructureTypeView) => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
	onDeleted: () => void;
}

export function StoragePanels({
	panels,
	selectedConnectionId,
	onSelect,
	onAdd,
	onEdit,
	onDatabaseSwitch,
	onDeleted,
	...access
}: StoragePanelsProps) {
	return panels.map((panel) =>
		"connection" in panel ? (
			<ConnectionPanel
				key={panel.connection.connection_id}
				connection={panel.connection}
				isSelected={panel.connection.connection_id === selectedConnectionId}
				onSelect={onSelect}
				onEdit={onEdit}
				onDatabaseSwitch={onDatabaseSwitch}
				onDeleted={onDeleted}
				{...access}
			/>
		) : (
			<UnconfiguredPanel
				key={panel.infrastructureType.infrastructure_type}
				infrastructureType={panel.infrastructureType}
				isKindEmpty={panel.isKindEmpty}
				onAdd={onAdd}
				{...access}
			/>
		),
	);
}
