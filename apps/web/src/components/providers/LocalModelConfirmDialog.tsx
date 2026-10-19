import { Check, X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useEffect, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { downloadLocalModel, inspectLocalModel, messageOf } from '@/lib/api';
import { formatBytes, formatInt } from '@/lib/format';
import { CAPABILITY_LABELS, type LocalModelInfo, type ProviderCapability } from '@/lib/providers/schemas';

export interface LocalModelRequest {
	modelId: string;
	capability: ProviderCapability;
}

type InspectionState =
	| { status: 'loading' }
	| { status: 'ready'; model: LocalModelInfo }
	| { status: 'failed'; message: string };

interface LocalModelConfirmDialogProps {
	request: LocalModelRequest | null;
	canWrite: boolean;
	onClose: () => void;
	onStarted: () => void;
}

function describeSize(model: LocalModelInfo): string {
	if (model.size_bytes === null) return 'Unknown';
	return `${formatBytes(model.size_bytes)}${model.size_is_approximate ? ' (approx.)' : ''}`;
}

function ModelFacts({ model }: { model: LocalModelInfo }) {
	const facts: [string, string][] = [
		['Capability', CAPABILITY_LABELS[model.capability]],
		['Download size', describeSize(model)],
		['Dimensions', model.dimensions !== null ? formatInt(model.dimensions) : 'Not applicable'],
		['Max tokens', model.max_sequence_tokens !== null ? formatInt(model.max_sequence_tokens) : 'Unknown'],
		['Languages', model.languages ?? 'Unknown'],
		['License', model.license ?? 'Unknown'],
	];
	return (
		<dl className="metric-strip">
			{facts.map(([label, fact]) => (
				<div key={label}>
					<dt>{label}</dt>
					<dd>{fact}</dd>
				</div>
			))}
		</dl>
	);
}

function DialogBody({ request, canWrite, onStarted }: Omit<LocalModelConfirmDialogProps, 'onClose'> & { request: LocalModelRequest }) {
	const [inspection, setInspection] = useState<InspectionState>({ status: 'loading' });
	const [acceptsRemoteCode, setAcceptsRemoteCode] = useState(false);
	const [isStarting, setIsStarting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let isCurrent = true;
		inspectLocalModel(request.modelId, request.capability)
			.then((model) => isCurrent && setInspection({ status: 'ready', model }))
			.catch((inspectError: unknown) => {
				if (isCurrent) setInspection({ status: 'failed', message: messageOf(inspectError, 'Could not read this model.') });
			});
		return () => {
			isCurrent = false;
		};
	}, [request]);

	const start = async (model: LocalModelInfo) => {
		setIsStarting(true);
		setError(null);
		try {
			await downloadLocalModel(model.model_id, model.capability, acceptsRemoteCode);
			onStarted();
		} catch (downloadError) {
			setError(messageOf(downloadError, 'The download could not start.'));
		} finally {
			setIsStarting(false);
		}
	};

	if (inspection.status === 'loading') {
		return (
			<div className="drawer-body" aria-busy="true">
				<span className="skeleton skeleton-node" />
				<div className="skeleton-lines">
					<span className="skeleton" />
					<span className="skeleton" />
				</div>
			</div>
		);
	}
	if (inspection.status === 'failed') {
		return (
			<div className="drawer-body">
				<Alert>{inspection.message}</Alert>
			</div>
		);
	}

	const { model } = inspection;
	const needsRemoteCodeConsent = model.curated && model.requires_remote_code;
	const shipsUntrustedCode = !model.curated && model.requires_remote_code;
	const isAlreadyReady = model.state === 'ready';
	return (
		<div className="drawer-body">
			<p className="subhead">
				<a href={model.huggingface_url} target="_blank" rel="noreferrer">
					{model.model_id}
				</a>
			</p>
			{model.description && <p className="hint">{model.description}</p>}
			<ModelFacts model={model} />
			{needsRemoteCodeConsent && (
				<Alert announces={false}>
					<span>This model runs custom Python code from its repository when it loads.</span>
					<label className="check-row">
						<input
							type="checkbox"
							checked={acceptsRemoteCode}
							onChange={(event) => setAcceptsRemoteCode(event.target.checked)}
						/>
						<span className="check-box" aria-hidden="true">
							<Check strokeWidth={3} />
						</span>
						<span className="check-row-text">
							<span className="check-row-title is-large">I trust this repository's code</span>
						</span>
					</label>
				</Alert>
			)}
			{shipsUntrustedCode && (
				<Alert announces={false}>
					This repository ships Python code. Models added by id never run repository code, so it may fail to load.
				</Alert>
			)}
			{isAlreadyReady && <p className="form-note">Already downloaded.</p>}
			{error && <Alert>{error}</Alert>}
			<div className="drawer-actions">
				<DialogPrimitive.Close className="btn btn-quiet">Cancel</DialogPrimitive.Close>
				<button
					type="button"
					className="btn btn-primary"
					disabled={!canWrite || isStarting || isAlreadyReady || (needsRemoteCodeConsent && !acceptsRemoteCode)}
					aria-busy={isStarting || undefined}
					onClick={() => void start(model)}
				>
					{isStarting ? 'Starting download' : 'Download'}
				</button>
			</div>
		</div>
	);
}

export function LocalModelConfirmDialog({ request, onClose, ...bodyProps }: LocalModelConfirmDialogProps) {
	return (
		<DialogPrimitive.Root open={request !== null} onOpenChange={(isOpen) => !isOpen && onClose()}>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="drawer-backdrop" />
				<DialogPrimitive.Content className="drawer" aria-describedby={undefined}>
					<div className="drawer-panel">
						<header className="drawer-head">
							<DialogPrimitive.Title className="drawer-title">Download a local model</DialogPrimitive.Title>
							<DialogPrimitive.Close className="drawer-close" aria-label="Close">
								<X aria-hidden="true" />
							</DialogPrimitive.Close>
						</header>
						{request && <DialogBody key={`${request.modelId}-${request.capability}`} request={request} {...bodyProps} />}
					</div>
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}
