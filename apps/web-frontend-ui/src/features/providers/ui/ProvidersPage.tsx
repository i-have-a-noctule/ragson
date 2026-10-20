import { useState } from "react";

import { Alert } from "@/shared/ui/Alert";
import { type ProvidersState, useProviders } from "../api/provider-queries";
import type { ProviderConnectionView } from "../model/provider-types";
import { ConnectionCard } from "./ConnectionCard";
import { ConnectionForm } from "./ConnectionForm";
import { ModelCatalog } from "./ModelCatalog";

const KEY_GENERATION_COMMAND =
	'uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"';
const READ_ONLY_REASON =
	"Set ADMIN_API_TOKEN in rag-backend and RAG_ADMIN_API_TOKEN in web-frontend-ui to make changes.";

type ReadyProvidersState = Extract<ProvidersState, { status: "ready" }>;
type FormTarget = { connection: ProviderConnectionView | null } | null;

function ProvidersSkeleton() {
	return (
		<div className="skeleton-lines" aria-busy="true">
			<span className="skeleton skeleton-node" />
			<span className="skeleton skeleton-node" />
		</div>
	);
}

interface ReadyProvidersProps {
	state: ReadyProvidersState;
	onEdit: (connection: ProviderConnectionView) => void;
	onAdd: () => void;
}

function ReadyProviders({ state, onEdit, onAdd }: ReadyProvidersProps) {
	const { catalog, connections, defaults } = state;
	const canWrite = catalog.admin_token_configured;
	const typesByName = new Map(
		catalog.types.map((providerType) => [
			providerType.provider_type,
			providerType,
		]),
	);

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

			<ModelCatalog
				connections={connections}
				defaults={defaults}
				canWrite={canWrite}
				writeDisabledReason={READ_ONLY_REASON}
				onAddConnection={onAdd}
			/>

			<section className="block" aria-labelledby="connections-title">
				<h2 className="panel-title" id="connections-title">
					Connections
				</h2>
				<div className="connection-list">
					{connections.map((connection) => (
						<ConnectionCard
							key={connection.connection_id}
							connection={connection}
							providerType={typesByName.get(connection.provider_type)}
							canWrite={canWrite}
							writeDisabledReason={READ_ONLY_REASON}
							onEdit={onEdit}
						/>
					))}
				</div>
			</section>
		</>
	);
}

export function ProvidersPage() {
	const providers = useProviders();
	const [formTarget, setFormTarget] = useState<FormTarget>(null);

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="providers-title">
				<h1 className="display" id="providers-title">
					Providers
				</h1>
				<p className="subhead">
					Every model your connections offer, what it does and which role uses
					it by default. A run can pick its own model for any role; these
					defaults fill in the rest. Connections from environment variables are
					read-only; the ones added here keep their secrets encrypted in the
					backend.
				</p>
			</section>

			{providers.status === "loading" && <ProvidersSkeleton />}
			{providers.status === "failed" && (
				<Alert>
					<span>{providers.message}</span>
					<button type="button" className="text-btn" onClick={providers.retry}>
						Try again
					</button>
				</Alert>
			)}
			{providers.status === "ready" && (
				<>
					<ReadyProviders
						state={providers}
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
