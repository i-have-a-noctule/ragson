import { useQuery } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { monogramOf } from "@/shared/lib/monogram";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { useUpdateRoleDefault } from "../api/provider-mutations";
import {
	connectionModelsQueryOptions,
	type ProvidersState,
} from "../api/provider-queries";
import {
	describeCurrentDefault,
	describeModelOption,
} from "../model/model-catalog";
import type {
	ProviderCapability,
	ProviderConnectionView,
	ProviderRole,
	ProviderType,
} from "../model/provider-types";
import {
	filteredRoleProviders,
	initialRoleConnectionId,
	isRoleDefault,
	listingCapabilityFor,
	OPTIONAL_ROLES,
	providerFiltersOf,
	ROLE_DESCRIPTIONS,
	ROLE_TITLES,
	roleProviders,
} from "../model/role-tabs";
import { BenchmarkLink } from "./BenchmarkLink";
import { ModelCombobox } from "./ModelCombobox";
import { StatusBadge } from "./StatusBadge";

type ReadyProvidersState = Extract<ProvidersState, { status: "ready" }>;
type Notice = { message: string; isError: boolean } | null;

interface ConnectionChoiceProps {
	role: ProviderRole;
	connection: ProviderConnectionView;
	state: ReadyProvidersState;
	isChecked: boolean;
	onChoose: (connectionId: string) => void;
}

function ConnectionChoice({
	role,
	connection,
	state,
	isChecked,
	onChoose,
}: ConnectionChoiceProps) {
	const isDefault = isRoleDefault(
		role,
		state.defaults,
		connection.connection_id,
	);
	const defaultModel = isDefault ? state.defaults.defaults[role]?.model : null;
	return (
		<label className="role-choice" data-checked={isChecked || undefined}>
			<input
				type="radio"
				name={`role-connection-${role}`}
				checked={isChecked}
				onChange={() => onChoose(connection.connection_id)}
			/>
			<span className="provider-mark" aria-hidden="true">
				{monogramOf(connection.provider_display_name)}
			</span>
			<span className="role-choice-text">
				<span className="role-choice-name">{connection.display_name}</span>
				{defaultModel ? (
					<span className="role-choice-model">{defaultModel}</span>
				) : (
					<span className="hint">{connection.provider_display_name}</span>
				)}
			</span>
			{isDefault ? (
				<span className="index-chip" data-tone="active">
					Default
				</span>
			) : (
				<StatusBadge state={connection.status.state} />
			)}
		</label>
	);
}

interface ChosenModelFactsProps {
	connectionId: string;
	capability: ProviderCapability;
	model: string;
}

function ChosenModelFacts({
	connectionId,
	capability,
	model,
}: ChosenModelFactsProps) {
	const options = useQuery(
		connectionModelsQueryOptions(connectionId, capability, false),
	);
	const option = options.data?.find((candidate) => candidate.model === model);
	if (!option) return null;
	return (
		<p className="role-model-facts">
			<BenchmarkLink benchmark={option.benchmark} />
			<span className="menu-item-meta">{describeModelOption(option)}</span>
		</p>
	);
}

interface RoleDefaultsPanelProps {
	role: ProviderRole;
	state: ReadyProvidersState;
	canWrite: boolean;
	writeDisabledReason: string;
	onAddConnection: (providerType: ProviderType) => void;
}

export function RoleDefaultsPanel({
	role,
	state,
	canWrite,
	writeDisabledReason,
	onAddConnection,
}: RoleDefaultsPanelProps) {
	const { catalog, connections, defaults } = state;
	const updateRoleDefault = useUpdateRoleDefault();
	const providers = roleProviders(role, connections, catalog.types);
	const [providerFilter, setProviderFilter] = useState<ProviderType | null>(
		null,
	);
	const [chosenConnectionId, setChosenConnectionId] = useState(() =>
		initialRoleConnectionId(role, defaults, providers),
	);
	const currentDefault = defaults.defaults[role];
	const [draftModel, setDraftModel] = useState(
		currentDefault?.connection_id === chosenConnectionId
			? currentDefault.model
			: "",
	);
	const [notice, setNotice] = useState<Notice>(null);

	const shown = filteredRoleProviders(providers, providerFilter);
	const providerFilters = providerFiltersOf(providers);
	const chosenConnection = connections.find(
		(connection) => connection.connection_id === chosenConnectionId,
	);
	const chosenModel = draftModel.trim();
	const liveListingTypes = new Set(
		catalog.types
			.filter((providerType) => providerType.supports_live_model_listing)
			.map((providerType) => providerType.provider_type),
	);
	const isUnchanged =
		currentDefault?.connection_id === chosenConnectionId &&
		currentDefault.model === chosenModel;
	const canSave =
		canWrite &&
		chosenConnection !== undefined &&
		chosenModel !== "" &&
		!isUnchanged &&
		!updateRoleDefault.isPending;
	const canClear =
		canWrite && OPTIONAL_ROLES.has(role) && Boolean(currentDefault);

	const chooseConnection = (connectionId: string) => {
		setChosenConnectionId(connectionId);
		setDraftModel(
			currentDefault?.connection_id === connectionId
				? currentDefault.model
				: "",
		);
		setNotice(null);
	};

	const saveDefault = async (model: string | null) => {
		setNotice(null);
		const selection =
			model && chosenConnectionId
				? { connection_id: chosenConnectionId, model }
				: null;
		try {
			await updateRoleDefault.mutateAsync({ role, selection });
			setNotice({
				message: selection
					? `${ROLE_TITLES[role]} now uses ${model}.`
					: `${ROLE_TITLES[role]} default cleared.`,
				isError: false,
			});
		} catch (error) {
			setNotice({
				message: messageOf(error, "The default could not be saved."),
				isError: true,
			});
		}
	};

	const renderChoices = (choices: ProviderConnectionView[]) =>
		choices.map((connection) => (
			<ConnectionChoice
				key={connection.connection_id}
				role={role}
				connection={connection}
				state={state}
				isChecked={connection.connection_id === chosenConnectionId}
				onChoose={chooseConnection}
			/>
		));

	return (
		<div className="role-layout">
			<div className="role-main">
				<header className="inspector-title">
					<span className="inspector-eyebrow">Default for every run</span>
					<h1 className="display" id="role-title">
						{ROLE_TITLES[role]}
					</h1>
					<p className="subhead">{ROLE_DESCRIPTIONS[role]}</p>
				</header>

				{providerFilters.length > 1 && (
					<div className="segmented" role="radiogroup" aria-label="Provider">
						{[null, ...providerFilters].map((providerType) => {
							const providerName =
								catalog.types.find(
									(candidate) => candidate.provider_type === providerType,
								)?.display_name ?? providerType;
							return (
								<label key={providerType ?? "every-provider"}>
									<input
										type="radio"
										name={`role-provider-filter-${role}`}
										checked={providerFilter === providerType}
										onChange={() => setProviderFilter(providerType)}
									/>
									{providerType ? providerName : "All"}
								</label>
							);
						})}
					</div>
				)}

				<fieldset className="role-group">
					<legend className="inspector-card-title">
						{role === "rerank" ? "Dedicated rerankers" : "Connected"}
					</legend>
					{shown.dedicated.length > 0 ? (
						<div className="role-choices">{renderChoices(shown.dedicated)}</div>
					) : (
						<p className="hint">
							No connected provider serves this role yet. Add one below.
						</p>
					)}
				</fieldset>

				{shown.listwise.length > 0 && (
					<fieldset className="role-group">
						<legend className="inspector-card-title">
							LLM listwise, from your LLM connections
						</legend>
						<div className="role-choices">{renderChoices(shown.listwise)}</div>
					</fieldset>
				)}

				{shown.available.length > 0 && (
					<section
						className="role-group"
						aria-labelledby="role-available-title"
					>
						<h2 className="inspector-card-title" id="role-available-title">
							Available to add
						</h2>
						<ul className="role-choices">
							{shown.available.map((providerType) => (
								<li key={providerType.provider_type} className="role-available">
									<span className="provider-mark" aria-hidden="true">
										{monogramOf(providerType.display_name)}
									</span>
									<span className="role-choice-name">
										{providerType.display_name}
									</span>
									<Button
										type="button"
										variant="quiet"
										disabled={!canWrite}
										title={canWrite ? undefined : writeDisabledReason}
										onClick={() => onAddConnection(providerType.provider_type)}
									>
										<Plus size={14} aria-hidden="true" />
										Connect
									</Button>
								</li>
							))}
						</ul>
					</section>
				)}
			</div>

			<aside
				className="inspector-card role-default-card"
				aria-label="Default model"
			>
				<h2 className="inspector-card-title">Current default</h2>
				<p className="role-current">
					{describeCurrentDefault(role, defaults, connections)}
				</p>
				{chosenConnection ? (
					<>
						<ModelCombobox
							key={`${role}-${chosenConnection.connection_id}`}
							label={`Model on ${chosenConnection.display_name}`}
							connectionId={chosenConnection.connection_id}
							capability={listingCapabilityFor(role, chosenConnection)}
							value={draftModel}
							supportsLiveListing={liveListingTypes.has(
								chosenConnection.provider_type,
							)}
							onChange={setDraftModel}
						/>
						{chosenModel && (
							<ChosenModelFacts
								connectionId={chosenConnection.connection_id}
								capability={listingCapabilityFor(role, chosenConnection)}
								model={chosenModel}
							/>
						)}
					</>
				) : (
					<p className="hint">Choose a connection to pick its model.</p>
				)}
				{role === "embedding" && (
					<p className="hint">
						Indexes keep the model they were built with. Build a new index to
						search with a new embedding model.
					</p>
				)}
				<div className="run-actions">
					<Button
						type="button"
						variant="primary"
						disabled={!canSave}
						title={canWrite ? undefined : writeDisabledReason}
						aria-busy={updateRoleDefault.isPending || undefined}
						onClick={() => void saveDefault(chosenModel)}
					>
						<Check size={14} aria-hidden="true" />
						{updateRoleDefault.isPending ? "Saving" : "Save default"}
					</Button>
					{canClear && (
						<Button
							type="button"
							variant="text"
							disabled={updateRoleDefault.isPending}
							onClick={() => void saveDefault(null)}
						>
							Clear default
						</Button>
					)}
				</div>
				<div role="status">
					{notice &&
						(notice.isError ? (
							<Alert announces={false}>{notice.message}</Alert>
						) : (
							<p className="hint">{notice.message}</p>
						))}
				</div>
			</aside>
		</div>
	);
}
