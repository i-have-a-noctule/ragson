import { type SyntheticEvent, useState } from "react";
import { useViewStart } from "@/shared/hooks/useViewStart";
import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { ArrowRightIcon, CheckIcon, PlugIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { StepBar } from "@/shared/ui/StepBar";
import { StepList } from "@/shared/ui/StepList";
import { type ProvidersState, useProviders } from "../api/provider-queries";
import type { SignInFailure } from "../model/chatgpt-plan";
import { groupedProviderTypes } from "../model/connection-form";
import {
	type ConnectionFormSearch,
	connectionFormReturn,
} from "../model/connection-form-return";
import {
	firstSetupStep,
	type SetupStepId,
	setupStepHeading,
	setupSteps,
} from "../model/connection-setup";
import { findConnection } from "../model/provider-inventory";
import { PROVIDER_LOGOS } from "../model/provider-logos";
import { CAPABILITY_LABELS } from "../model/provider-roles";
import type {
	ProviderConnectionView,
	ProviderType,
	ProviderTypeView,
} from "../model/provider-types";
import type { RoleTab } from "../model/role-tabs";
import { ChatGPTSignInStep } from "./ChatGPTSignInStep";
import { ConnectionForm } from "./ConnectionForm";
import { ReturnLink, useReturnTo } from "./ConnectionFormReturn";
import { DefaultModelsStep } from "./DefaultModelsStep";
import { SetupDoneStep } from "./SetupDoneStep";

type ReadyProvidersState = Extract<ProvidersState, { status: "ready" }>;

interface ProviderPickerProps {
	providerTypes: ProviderTypeView[];
	connectedProviderTypes: ReadonlySet<ProviderType>;
	selected: ProviderType | null;
	onSelect: (providerType: ProviderType) => void;
}

function ProviderPicker({
	providerTypes,
	connectedProviderTypes,
	selected,
	onSelect,
}: ProviderPickerProps) {
	return (
		<div className="provider-picker">
			{groupedProviderTypes(providerTypes)
				.filter((group) => group.providerTypes.length > 0)
				.map((group) => (
					<fieldset key={group.label} className="provider-picker-group">
						<legend className="provider-picker-legend">{group.label}</legend>
						<div className="provider-picker-grid">
							{group.providerTypes.map((providerType) => (
								<label
									key={providerType.provider_type}
									className="provider-pick"
								>
									<input
										type="radio"
										name="setup-provider-type"
										value={providerType.provider_type}
										checked={selected === providerType.provider_type}
										onChange={() => onSelect(providerType.provider_type)}
									/>
									<span className="provider-mark">
										<BrandLogo
											logo={PROVIDER_LOGOS[providerType.provider_type]}
										/>
									</span>
									<span className="provider-pick-text">
										<span className="provider-pick-name">
											{providerType.display_name}
										</span>
										<span className="provider-pick-jobs">
											{connectedProviderTypes.has(
												providerType.provider_type,
											) && (
												<>
													<span className="provider-pick-connected">
														<CheckIcon size={12} />
														Connected
													</span>
													{" · "}
												</>
											)}
											{providerType.capabilities
												.map((capability) => CAPABILITY_LABELS[capability])
												.join(" · ")}
										</span>
									</span>
								</label>
							))}
						</div>
					</fieldset>
				))}
		</div>
	);
}

interface ProviderStepProps {
	state: ReadyProvidersState;
	selected: ProviderType | null;
	onSelect: (providerType: ProviderType) => void;
	onCancel: () => void;
	onContinue: () => void;
}

function ProviderStep({
	state,
	selected,
	onSelect,
	onCancel,
	onContinue,
}: ProviderStepProps) {
	const submit = (event: SyntheticEvent) => {
		event.preventDefault();
		if (selected) onContinue();
	};
	return (
		<form
			className="record-form"
			noValidate
			aria-labelledby="setup-provider-title"
			onSubmit={submit}
		>
			<StepBar
				heading={
					<div className="form-step-heading">
						<span className="form-step-number">
							{setupStepHeading("provider")}
						</span>
						<h2 className="panel-title" id="setup-provider-title">
							<PlugIcon className="title-icon" aria-hidden="true" />
							Choose a provider
						</h2>
					</div>
				}
				actions={
					<>
						<Button type="button" variant="quiet" onClick={onCancel}>
							Cancel
						</Button>
						<Button type="submit" variant="primary" disabled={!selected}>
							<ArrowRightIcon size={14} aria-hidden="true" />
							Continue
						</Button>
					</>
				}
			/>
			<p className="hint">
				Pick the company or the endpoint you have an account with. Ragson uses
				your own key or your own subscription, so that company bills you
				directly.
			</p>
			<ProviderPicker
				providerTypes={state.catalog.types}
				connectedProviderTypes={
					new Set(state.connections.map((connected) => connected.provider_type))
				}
				selected={selected}
				onSelect={onSelect}
			/>
		</form>
	);
}

const creatableProviderType = (
	providerTypes: ProviderTypeView[],
	candidate: string | undefined,
): ProviderType | null =>
	groupedProviderTypes(providerTypes)
		.flatMap((group) => group.providerTypes)
		.find((providerType) => providerType.provider_type === candidate)
		?.provider_type ?? null;

interface ConnectionSetupProps {
	state: ReadyProvidersState;
	initialProviderType: ProviderType | null;
	signedInConnection: ProviderConnectionView | null;
	signInFailure: SignInFailure | null;
	onFinish: () => void;
}

function ConnectionSetup({
	state,
	initialProviderType,
	signedInConnection,
	signInFailure,
	onFinish,
}: ConnectionSetupProps) {
	const [step, setStep] = useState<SetupStepId>(
		firstSetupStep(initialProviderType, signedInConnection),
	);
	useViewStart(step);
	const [providerType, setProviderType] = useState(initialProviderType);
	const [savedConnection, setSavedConnection] =
		useState<ProviderConnectionView | null>(signedInConnection);
	const [savedDefaults, setSavedDefaults] = useState<RoleTab[] | null>(null);
	const providerTypeView = state.catalog.types.find(
		(candidate) => candidate.provider_type === providerType,
	);
	const signsInWithBrowser = providerTypeView?.signs_in_with_browser ?? false;
	// The list query polls while the first test runs, so it holds the newest status.
	const connection = savedConnection
		? (state.connections.find(
				(candidate) =>
					candidate.connection_id === savedConnection.connection_id,
			) ?? savedConnection)
		: null;
	const startAgain = () => {
		setStep("provider");
		setProviderType(null);
		setSavedConnection(null);
		setSavedDefaults(null);
	};

	return (
		<div className="creation-wizard">
			<StepList
				label="Steps to add a connection"
				steps={setupSteps({
					current: step,
					providerName: providerTypeView?.display_name ?? null,
					connectionName: connection?.display_name ?? null,
					savedDefaults,
				})}
			/>
			<div className="creation-panel">
				{step === "provider" && (
					<ProviderStep
						state={state}
						selected={providerType}
						onSelect={setProviderType}
						onCancel={onFinish}
						onContinue={() => setStep("connect")}
					/>
				)}
				{step === "connect" && signsInWithBrowser && (
					<ChatGPTSignInStep
						stepHeading={setupStepHeading("connect")}
						failure={signInFailure}
						onBack={() => setStep("provider")}
					/>
				)}
				{step === "connect" && providerType && !signsInWithBrowser && (
					<ConnectionForm
						key={providerType}
						providerTypes={state.catalog.types}
						connection={null}
						initialProviderType={providerType}
						secretsStorageAvailable={state.catalog.secrets_storage_available}
						stepHeading={setupStepHeading("connect")}
						cancelLabel="Back"
						onCancel={() => setStep("provider")}
						onSaved={(saved) => {
							setSavedConnection(saved);
							setStep("models");
						}}
					/>
				)}
				{step === "models" && connection && (
					<DefaultModelsStep
						state={state}
						connection={connection}
						onSkip={() => {
							setSavedDefaults([]);
							setStep("done");
						}}
						onSaved={(roles) => {
							setSavedDefaults(roles);
							setStep("done");
						}}
					/>
				)}
				{step === "done" && connection && (
					<SetupDoneStep
						state={state}
						connection={connection}
						savedDefaults={savedDefaults ?? []}
						onAddAnother={startAgain}
						onFinish={onFinish}
					/>
				)}
			</div>
		</div>
	);
}

/** Level 2 of the Models section: the guided setup that adds a provider connection. */
export function ConnectionSetupPage({
	search,
}: {
	search: ConnectionFormSearch;
}) {
	const providers = useProviders();
	const target = connectionFormReturn(search, null);
	const goBack = useReturnTo(target);

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="connection-setup-title">
				<ReturnLink target={target} />
				<PageHeader
					icon={PlugIcon}
					title="Add a connection"
					titleId="connection-setup-title"
					description="Connect a provider account in a few steps. Choosing default models is optional."
				/>
			</section>
			{providers.status === "loading" && (
				<Loader size="page" label="Loading the providers" />
			)}
			{providers.status === "failed" && (
				<Alert>
					<span>{providers.message}</span>
					<Button type="button" variant="quiet" onClick={providers.retry}>
						Try again
					</Button>
				</Alert>
			)}
			{providers.status === "ready" && (
				<ConnectionSetup
					state={providers}
					initialProviderType={creatableProviderType(
						providers.catalog.types,
						search.providerType,
					)}
					signedInConnection={findConnection(
						providers.connections,
						search.connectionId,
					)}
					signInFailure={search.signInError ?? null}
					onFinish={goBack}
				/>
			)}
		</div>
	);
}
