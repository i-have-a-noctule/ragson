import { RefreshCw } from 'lucide-react';
import { useConnectionModels } from '@/hooks/useConnectionModels';
import type { ProviderCapability, ProviderModelOption } from '@/lib/providers/schemas';

interface ModelComboboxProps {
	id: string;
	label: string;
	connectionId: string;
	capability: ProviderCapability;
	value: string;
	placeholder?: string;
	supportsLiveListing: boolean;
	onChange: (model: string) => void;
}

function optionLabel(option: ProviderModelOption): string {
	if (option.source === 'local') return option.downloaded ? 'downloaded' : 'not downloaded, download it in Providers';
	if (option.source === 'live') return 'from the provider';
	return option.context_window_tokens ? `${option.context_window_tokens.toLocaleString('en-US')} tokens` : 'catalog';
}

export function ModelCombobox({
	id,
	label,
	connectionId,
	capability,
	value,
	placeholder,
	supportsLiveListing,
	onChange,
}: ModelComboboxProps) {
	const { state, load } = useConnectionModels();
	const listId = `${id}-models`;
	const options = state.status === 'ready' ? state.options : [];
	const chosenOption = options.find((option) => option.model === value);
	const isUndownloadedLocalModel = chosenOption?.source === 'local' && chosenOption.downloaded === false;

	return (
		<div className="field">
			<label className="field-label" htmlFor={id}>
				{label}
			</label>
			<div className="model-combobox">
				<input
					id={id}
					className="field-input"
					list={listId}
					value={value}
					placeholder={placeholder ?? 'Pick or type a model id'}
					autoComplete="off"
					spellCheck={false}
					aria-invalid={isUndownloadedLocalModel || undefined}
					onFocus={() => void load(connectionId, capability, false)}
					onChange={(event) => onChange(event.target.value)}
				/>
				{supportsLiveListing && (
					<button
						type="button"
						className="text-btn"
						aria-busy={state.status === 'loading' || undefined}
						onClick={() => void load(connectionId, capability, true)}
					>
						<RefreshCw size={12} aria-hidden="true" /> Refresh from provider
					</button>
				)}
			</div>
			<datalist id={listId}>
				{options.map((option) => (
					<option key={option.model} value={option.model} label={optionLabel(option)} />
				))}
			</datalist>
			{state.status === 'failed' && <p className="field-error">{state.message}</p>}
			{isUndownloadedLocalModel && <p className="field-error">Download this model in Providers before using it.</p>}
		</div>
	);
}
