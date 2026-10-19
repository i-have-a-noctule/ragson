import type { ChangeEvent } from 'react';
import type { CredentialFieldView } from '@/lib/providers/schemas';

const SERVICE_ACCOUNT_TEXTAREA_ROWS = 5;

export const isSecretField = (field: CredentialFieldView) => field.kind === 'secret' || field.kind === 'json_secret';

interface CredentialInputProps {
	field: CredentialFieldView;
	settingValue: string;
	secretValue: string;
	secretHint: string | undefined;
	isCleared: boolean;
	secretsStorageAvailable: boolean;
	onSettingChange: (fieldName: string, fieldValue: string) => void;
	onSecretChange: (fieldName: string, fieldValue: string) => void;
	onSecretClear: (fieldName: string) => void;
}

async function readChosenFile(event: ChangeEvent<HTMLInputElement>): Promise<string | null> {
	const file = event.target.files?.[0];
	return file ? file.text() : null;
}

function secretPlaceholder(field: CredentialFieldView, secretHint: string | undefined, isCleared: boolean) {
	if (isCleared) return 'Cleared on save';
	if (secretHint) return `Saved: ${secretHint}. Leave empty to keep it.`;
	return field.placeholder ?? undefined;
}

export function CredentialInput({
	field,
	settingValue,
	secretValue,
	secretHint,
	isCleared,
	secretsStorageAvailable,
	onSettingChange,
	onSecretChange,
	onSecretClear,
}: CredentialInputProps) {
	const inputId = `credential-${field.name}`;
	const canClear = Boolean(secretHint) && !field.required && !isCleared;
	const label = `${field.label}${field.required ? '' : ' (optional)'}`;

	if (!isSecretField(field)) {
		return (
			<div className="field">
				<label className="field-label" htmlFor={inputId}>
					{label}
				</label>
				<input
					id={inputId}
					className="field-input"
					type={field.kind === 'url' ? 'url' : 'text'}
					value={settingValue}
					placeholder={field.placeholder ?? undefined}
					required={field.required}
					onChange={(event) => onSettingChange(field.name, event.target.value)}
				/>
			</div>
		);
	}

	const placeholder = secretPlaceholder(field, secretHint, isCleared);
	return (
		<div className="field">
			<label className="field-label" htmlFor={inputId}>
				{label}
			</label>
			{field.kind === 'json_secret' ? (
				<>
					<textarea
						id={inputId}
						className="field-textarea"
						rows={SERVICE_ACCOUNT_TEXTAREA_ROWS}
						spellCheck={false}
						value={secretValue}
						placeholder={placeholder ?? 'Paste the service account JSON'}
						disabled={!secretsStorageAvailable}
						onChange={(event) => onSecretChange(field.name, event.target.value)}
					/>
					<input
						type="file"
						accept="application/json,.json"
						aria-label={`Load ${field.label} from a file`}
						disabled={!secretsStorageAvailable}
						onChange={(event) =>
							void readChosenFile(event).then((fileText) => fileText !== null && onSecretChange(field.name, fileText))
						}
					/>
				</>
			) : (
				<input
					id={inputId}
					className="field-input"
					type="password"
					autoComplete="off"
					value={secretValue}
					placeholder={placeholder}
					disabled={!secretsStorageAvailable}
					onChange={(event) => onSecretChange(field.name, event.target.value)}
				/>
			)}
			{canClear && (
				<button type="button" className="text-btn" onClick={() => onSecretClear(field.name)}>
					Clear saved value
				</button>
			)}
		</div>
	);
}
