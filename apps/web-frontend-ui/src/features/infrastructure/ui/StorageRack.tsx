import { Plus, RefreshCw } from "lucide-react";
import { useState } from "react";
import { StatusBadge } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { useTestInfrastructureConnection } from "../api/infrastructure-mutations";
import { KIND_LABELS } from "../model/infrastructure-catalog";
import {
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

const EMPTY_BAY_NOTES: Record<InfrastructureKind, string> = {
	vector_store:
		"Knowledge bases cannot be indexed until a vector store is set.",
	database: "Runs, datasets and experiments cannot be saved until this is set.",
	graph_store:
		"The knowledge graph strategy and agentic link following stay off until this is set.",
};

interface BayProps {
	bay: StorageBay;
	position: number;
	selectedConnectionId: string | null;
	canWrite: boolean;
	writeDisabledReason: string;
	onSelect: (connectionId: string) => void;
	onAdd: (infrastructureType: InfrastructureTypeView) => void;
}

function EngineSlot({
	connection,
	isSelected,
	onSelect,
}: {
	connection: InfrastructureConnectionView;
	isSelected: boolean;
	onSelect: (connectionId: string) => void;
}) {
	return (
		<button
			type="button"
			className="rack-slot"
			aria-current={isSelected || undefined}
			title={`${connection.display_name}, ${SOURCE_LABELS[connection.source]}`}
			onClick={() => onSelect(connection.connection_id)}
		>
			<span className="rack-slot-mark">
				<BrandLogo logo={STORAGE_LOGOS[connection.infrastructure_type]} />
			</span>
			{connection.display_name}
		</button>
	);
}

function Bay({
	bay,
	position,
	selectedConnectionId,
	canWrite,
	writeDisabledReason,
	onSelect,
	onAdd,
}: BayProps) {
	const testConnection = useTestInfrastructureConnection();
	const [testError, setTestError] = useState<string | null>(null);
	const { active } = bay;
	const titleId = `rack-bay-${bay.kind}`;
	const writeTitle = canWrite ? undefined : writeDisabledReason;
	const isBaySelected =
		selectedConnectionId !== null &&
		[active, ...bay.standby].some(
			(connection) => connection?.connection_id === selectedConnectionId,
		);

	const runTest = async (connectionId: string) => {
		setTestError(null);
		try {
			await testConnection.mutateAsync(connectionId);
		} catch (error) {
			setTestError(messageOf(error, "The test could not run."));
		}
	};

	return (
		<section
			className="rack-bay"
			aria-labelledby={titleId}
			data-empty={active === null || undefined}
			data-selected={isBaySelected || undefined}
		>
			<div className="rack-bay-label">
				<span className="inspector-eyebrow">Bay {position}</span>
				<h2 className="rack-bay-title" id={titleId}>
					{KIND_LABELS[bay.kind]}
				</h2>
				<p className="hint">{KIND_CONTENTS[bay.kind]}</p>
			</div>

			{active ? (
				<button
					type="button"
					className="rack-engine"
					aria-current={
						active.connection_id === selectedConnectionId || undefined
					}
					onClick={() => onSelect(active.connection_id)}
				>
					<span className="rack-engine-mark">
						<BrandLogo logo={STORAGE_LOGOS[active.infrastructure_type]} />
					</span>
					<span className="rack-engine-text">
						<span className="rack-engine-name">
							{active.display_name}
							<span className="index-chip" data-tone="active">
								Active
							</span>
						</span>
						<span className="rack-engine-meta">
							<StatusBadge state={active.status.state} />
							<span className="hint">
								{active.type_display_name} · {SOURCE_LABELS[active.source]}
							</span>
						</span>
					</span>
				</button>
			) : (
				<div className="rack-engine" data-empty>
					<span className="rack-engine-mark" aria-hidden="true" />
					<span className="rack-engine-text">
						<span className="rack-engine-name">Empty bay</span>
						<span className="hint">{EMPTY_BAY_NOTES[bay.kind]}</span>
					</span>
				</div>
			)}

			<div className="rack-slots">
				{bay.standby.length > 0 && (
					<div className="rack-slot-group">
						<span className="inspector-eyebrow">Connected</span>
						<div className="rack-slot-row">
							{bay.standby.map((connection) => (
								<EngineSlot
									key={connection.connection_id}
									connection={connection}
									isSelected={connection.connection_id === selectedConnectionId}
									onSelect={onSelect}
								/>
							))}
						</div>
					</div>
				)}
				{bay.available.length > 0 && (
					<div className="rack-slot-group">
						<span className="inspector-eyebrow">
							{active ? "Available to add" : "Fits this bay"}
						</span>
						<div className="rack-slot-row">
							{bay.available.map((infrastructureType) => (
								<button
									key={infrastructureType.infrastructure_type}
									type="button"
									className="rack-slot"
									data-tone="available"
									disabled={!canWrite}
									title={writeTitle}
									onClick={() => onAdd(infrastructureType)}
								>
									<span className="rack-slot-mark">
										<BrandLogo
											logo={
												STORAGE_LOGOS[infrastructureType.infrastructure_type]
											}
										/>
									</span>
									{infrastructureType.display_name}
									<Plus size={12} aria-hidden="true" />
								</button>
							))}
						</div>
					</div>
				)}
			</div>

			<div className="rack-actions">
				{active ? (
					<Button
						type="button"
						variant="quiet"
						disabled={!canWrite || testConnection.isPending}
						title={writeTitle}
						aria-busy={testConnection.isPending || undefined}
						onClick={() => void runTest(active.connection_id)}
					>
						<RefreshCw size={14} aria-hidden="true" />
						{testConnection.isPending ? "Testing" : "Test"}
					</Button>
				) : (
					bay.available[0] && (
						<Button
							type="button"
							variant="quiet"
							disabled={!canWrite}
							title={writeTitle}
							onClick={() => onAdd(bay.available[0])}
						>
							<Plus size={14} aria-hidden="true" />
							Connect {bay.available[0].display_name}
						</Button>
					)
				)}
				{testError && <p className="row-error">{testError}</p>}
			</div>
		</section>
	);
}

interface StorageRackProps {
	bays: StorageBay[];
	selectedConnectionId: string | null;
	canWrite: boolean;
	writeDisabledReason: string;
	onSelect: (connectionId: string) => void;
	onAdd: (infrastructureType: InfrastructureTypeView) => void;
}

export function StorageRack({ bays, ...bayProps }: StorageRackProps) {
	return (
		<div className="storage-rack">
			{bays.map((bay, index) => (
				<Bay key={bay.kind} bay={bay} position={index + 1} {...bayProps} />
			))}
		</div>
	);
}
