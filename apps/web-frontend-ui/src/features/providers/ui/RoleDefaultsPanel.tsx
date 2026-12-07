import { useQuery } from "@tanstack/react-query";
import {
	ArrowRight,
	Check,
	CircleCheck,
	Plug,
	PlugZap,
	Plus,
} from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
import { useUpdateRoleDefault } from "../api/provider-mutations";
import {
	connectionModelsQueryOptions,
	type ProvidersState,
} from "../api/provider-queries";
import {
	describeCurrentDefault,
	describeModelOption,
} from "../model/model-catalog";
import { verificationTag } from "../model/provider-board";
import { PROVIDER_LOGOS } from "../model/provider-logos";
import { ROLE_CAPABILITY } from "../model/provider-roles";
import type {
	ProviderCapability,
	ProviderConnectionView,
	ProviderType,
} from "../model/provider-types";
import {
	filteredRoleProviders,
	initialRoleConnectionId,
	isRoleDefault,
	OPTIONAL_ROLES,
	providerFiltersOf,
	ROLE_DESCRIPTIONS,
	ROLE_TITLES,
	type RoleTab,
	roleProviders,
} from "../model/role-tabs";
import { BenchmarkLink } from "./BenchmarkLink";
import { ModelCombobox } from "./ModelCombobox";
import { StatusBadge } from "./StatusBadge";

type ReadyProvidersState = Extract<ProvidersState, { status: "ready" }>;
type Notice = { message: string; isError: boolean } | null;

const EVERY_PROVIDER = "every-provider";

interface ConnectionChoiceProps {
	role: RoleTab;
	connection: ProviderConnectionView;
	state: ReadyProvidersState;
	isChecked: boolean;
	onChoose: (connectionId: string) => void;
	onManage: (connectionId: string) => void;
}

function ConnectionChoice({
	role,
	connection,
	state,
	isChecked,
	onChoose,
	onManage,
}: ConnectionChoiceProps) {
	const isDefault = isRoleDefault(
		role,
		state.defaults,
		connection.connection_id,
	);
	const defaultModel = isDefault ? state.defaults.defaults[role]?.model : null;
	return (
		<div className="role-choice" data-checked={isChecked || undefined}>
			<label className="role-choice-pick">
				<input
					type="radio"
					name={`role-connection-${role}`}
					checked={isChecked}
					onChange={() => onChoose(connection.connection_id)}
				/>
				<span className="provider-mark">
					<BrandLogo logo={PROVIDER_LOGOS[connection.provider_type]} />
				</span>
				<span className="role-choice-text">
					<span className="role-choice-name">{connection.display_name}</span>
					{defaultModel ? (
						<span className="role-choice-model">{defaultModel}</span>
					) : (
						<span className="hint">{connection.provider_display_name}</span>
					)}
				</span>
			</label>
			<div className="role-choice-status">
				{isDefault ? (
					<span className="index-chip" data-tone="active">
						Default
					</span>
				) : (
					<StatusBadge state={connection.status.state} />
				)}
				<Button
					type="button"
					variant="text"
					onClick={() => onManage(connection.connection_id)}
				>
					Manage
					<ArrowRight size={14} aria-hidden="true" />
				</Button>
			</div>
		</div>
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
	role: RoleTab;
	state: ReadyProvidersState;
	canWrite: boolean;
	writeDisabledReason: string;
	onAddConnection: (providerType: ProviderType) => void;
	onManageConnection: (connectionId: string) => void;
}

export function RoleDefaultsPanel({
	role,
	state,
	canWrite,
	writeDisabledReason,
	onAddConnection,
	onManageConnection,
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
	const providerNameOf = (providerType: ProviderType) =>
		catalog.types.find((candidate) => candidate.provider_type === providerType)
			?.display_name ?? providerType;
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
			const saved = await updateRoleDefault.mutateAsync({ role, selection });
			const tag = selection
				? verificationTag(saved.verifications?.[role])
				: null;
			setNotice({
				message: selection
					? `${ROLE_TITLES[role]} now uses ${model}.${tag ? ` Could not verify it: ${tag.reason}` : ""}`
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
				onManage={onManageConnection}
			/>
		));

	return (
		<div className="role-layout">
			<div className="role-main">
				<p className="hint">{ROLE_DESCRIPTIONS[role]}</p>

				{providerFilters.length > 1 && (
					<div className="field role-provider-filter">
						<Label htmlFor={`role-provider-filter-${role}`} icon={Plug}>
							Provider
						</Label>
						<Select
							value={providerFilter ?? EVERY_PROVIDER}
							onValueChange={(value) =>
								setProviderFilter(
									providerFilters.find(
										(providerType) => providerType === value,
									) ?? null,
								)
							}
						>
							<SelectTrigger id={`role-provider-filter-${role}`}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={EVERY_PROVIDER}>All providers</SelectItem>
								{providerFilters.map((providerType) => (
									<SelectItem key={providerType} value={providerType}>
										<span className="logo-option">
											<BrandLogo logo={PROVIDER_LOGOS[providerType]} />
											{providerNameOf(providerType)}
										</span>
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
				)}

				<fieldset className="role-group">
					<legend className="inspector-card-title">Connected</legend>
					{shown.connected.length > 0 ? (
						<div className="role-choices">{renderChoices(shown.connected)}</div>
					) : (
						<p className="hint">
							No connected provider serves this role yet. Add one below.
						</p>
					)}
				</fieldset>

				{shown.available.length > 0 && (
					<section
						className="role-group"
						aria-labelledby="role-available-title"
					>
						<h2 className="inspector-card-title" id="role-available-title">
							<PlugZap className="title-icon" aria-hidden="true" />
							Available to add
						</h2>
						<ul className="role-choices">
							{shown.available.map((providerType) => (
								<li key={providerType.provider_type} className="role-available">
									<span className="provider-mark">
										<BrandLogo
											logo={PROVIDER_LOGOS[providerType.provider_type]}
										/>
									</span>
									<span className="role-choice-name">
										{providerType.display_name}
									</span>
									<Button
										type="button"
										variant="text"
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
				<h2 className="inspector-card-title">
					<CircleCheck className="title-icon" aria-hidden="true" />
					Current default
				</h2>
				<p className="role-current">
					{describeCurrentDefault(role, defaults, connections)}
				</p>
				{chosenConnection ? (
					<>
						<ModelCombobox
							key={`${role}-${chosenConnection.connection_id}`}
							label={`Model on ${chosenConnection.display_name}`}
							connectionId={chosenConnection.connection_id}
							capability={ROLE_CAPABILITY[role]}
							value={draftModel}
							supportsLiveListing={liveListingTypes.has(
								chosenConnection.provider_type,
							)}
							onChange={setDraftModel}
						/>
						{chosenModel && (
							<ChosenModelFacts
								connectionId={chosenConnection.connection_id}
								capability={ROLE_CAPABILITY[role]}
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
							variant="quiet"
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
