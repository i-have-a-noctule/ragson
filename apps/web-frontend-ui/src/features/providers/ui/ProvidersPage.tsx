import { useNavigate } from "@tanstack/react-router";
import { Boxes, Plus } from "lucide-react";
import { useState } from "react";

import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	type InventoryGroup,
	ResourceInventory,
} from "@/shared/ui/ResourceInventory";
import { type ProvidersState, useProviders } from "../api/provider-queries";
import {
	ALL_MODELS_ITEM_ID,
	connectionsBySource,
	describeRoleCount,
	findConnection,
	type ProvidersSearch,
	type ProviderView,
	SOURCE_LABELS,
} from "../model/provider-inventory";
import type { ProviderConnectionView } from "../model/provider-types";
import { ConnectionForm } from "./ConnectionForm";
import { ConnectionInspector } from "./ConnectionInspector";
import { ModelCatalog } from "./ModelCatalog";
import { StatusLight } from "./StatusBadge";

const KEY_GENERATION_COMMAND =
	'uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"';
const READ_ONLY_REASON =
	"Set ADMIN_API_TOKEN in rag-backend and RAG_ADMIN_API_TOKEN in web-frontend-ui to make changes.";

type ReadyProvidersState = Extract<ProvidersState, { status: "ready" }>;
type FormTarget = { connection: ProviderConnectionView | null } | null;

function ProvidersSkeleton() {
	return (
		<div className="resource-layout" aria-busy="true">
			<div className="resource-inventory skeleton-lines">
				<span className="skeleton skeleton-node" />
				<span className="skeleton skeleton-node" />
			</div>
			<div className="resource-inspector">
				<span className="skeleton skeleton-node" />
			</div>
		</div>
	);
}

function inventoryGroups(
	connections: ProviderConnectionView[],
): InventoryGroup[] {
	return [
		{
			id: "catalog",
			label: "Catalog",
			items: [
				{
					id: ALL_MODELS_ITEM_ID,
					label: "All models",
					marker: <Boxes size={14} aria-hidden="true" />,
				},
			],
		},
		...connectionsBySource(connections).map((group) => ({
			id: group.source,
			label: SOURCE_LABELS[group.source],
			items: group.connections.map((connection) => ({
				id: connection.connection_id,
				label: connection.display_name,
				marker: <StatusLight state={connection.status.state} />,
				tag: describeRoleCount(connection),
			})),
		})),
	];
}

interface ReadyProvidersProps {
	state: ReadyProvidersState;
	search: ProvidersSearch;
	onSearchChange: (search: ProvidersSearch) => void;
	onEdit: (connection: ProviderConnectionView) => void;
	onAdd: () => void;
}

function ReadyProviders({
	state,
	search,
	onSearchChange,
	onEdit,
	onAdd,
}: ReadyProvidersProps) {
	const { catalog, connections, defaults } = state;
	const canWrite = catalog.admin_token_configured;
	const selected = findConnection(connections, search.connection);

	return (
		<>
			{!catalog.secrets_storage_available && (
				<Alert announces={false}>
					<span>
						Secrets entered here are disabled. Set PROVIDER_SECRETS_MASTER_KEYS
						in rag-backend to store them encrypted. Generate a key with:
					</span>
					<code>{KEY_GENERATION_COMMAND}</code>
				</Alert>
			)}
			{!canWrite && (
				<Alert announces={false}>Read-only. {READ_ONLY_REASON}</Alert>
			)}

			<div className="resource-layout">
				<ResourceInventory
					label="Providers"
					groups={inventoryGroups(connections)}
					selectedId={selected?.connection_id ?? ALL_MODELS_ITEM_ID}
					onSelect={(itemId) =>
						onSearchChange(
							itemId === ALL_MODELS_ITEM_ID ? {} : { connection: itemId },
						)
					}
					footer={
						<div className="inventory-footer">
							<Button
								type="button"
								variant="primary"
								disabled={!canWrite}
								title={canWrite ? undefined : READ_ONLY_REASON}
								onClick={onAdd}
							>
								<Plus size={14} aria-hidden="true" />
								Add connection
							</Button>
						</div>
					}
				/>
				{selected ? (
					<ConnectionInspector
						key={selected.connection_id}
						connection={selected}
						providerType={catalog.types.find(
							(providerType) =>
								providerType.provider_type === selected.provider_type,
						)}
						connections={connections}
						defaults={defaults}
						view={search.view ?? "overview"}
						canWrite={canWrite}
						writeDisabledReason={READ_ONLY_REASON}
						onViewChange={(view: ProviderView) =>
							onSearchChange({ connection: selected.connection_id, view })
						}
						onEdit={onEdit}
						onDeleted={() => onSearchChange({})}
					/>
				) : (
					<section
						className="resource-inspector"
						aria-labelledby="inspector-title"
					>
						<header className="inspector-title">
							<span className="inspector-eyebrow">Providers</span>
							<h1 className="display" id="inspector-title">
								All models
							</h1>
							<p className="subhead">
								Every model your connections offer and the role it serves by
								default. A run can pick its own model for any role; these
								defaults fill in the rest.
							</p>
						</header>
						<ModelCatalog
							connections={connections}
							defaults={defaults}
							canWrite={canWrite}
							writeDisabledReason={READ_ONLY_REASON}
						/>
					</section>
				)}
			</div>
		</>
	);
}

interface ProvidersPageProps {
	search: ProvidersSearch;
}

export function ProvidersPage({ search }: ProvidersPageProps) {
	const providers = useProviders();
	const navigate = useNavigate();
	const [formTarget, setFormTarget] = useState<FormTarget>(null);
	const showSearch = (nextSearch: ProvidersSearch) =>
		void navigate({ to: "/providers", search: nextSearch });

	return (
		<div className="workspace-section">
			{providers.status === "loading" && <ProvidersSkeleton />}
			{providers.status === "failed" && (
				<Alert>
					<span>{providers.message}</span>
					<Button type="button" variant="text" onClick={providers.retry}>
						Try again
					</Button>
				</Alert>
			)}
			{providers.status === "ready" && (
				<>
					<ReadyProviders
						state={providers}
						search={search}
						onSearchChange={showSearch}
						onEdit={(connection) => setFormTarget({ connection })}
						onAdd={() => setFormTarget({ connection: null })}
					/>
					<ConnectionForm
						isOpen={formTarget !== null}
						providerTypes={providers.catalog.types}
						connection={formTarget?.connection ?? null}
						secretsStorageAvailable={
							providers.catalog.secrets_storage_available
						}
						onClose={() => setFormTarget(null)}
					/>
				</>
			)}
		</div>
	);
}
