import type { ChangeEvent } from "react";
import { Button } from "@/shared/ui/button";
import {
	BoxesIcon,
	CoinsIcon,
	EraserIcon,
	GlobeIcon,
	type IconComponent,
	KeyRoundIcon,
	TextCursorInputIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import { isSecretField, secretPlaceholderFor } from "../model/connection-form";
import type { CredentialFieldView } from "../model/provider-types";

const FIELD_ICONS: Record<CredentialFieldView["kind"], IconComponent> = {
	text: TextCursorInputIcon,
	url: GlobeIcon,
	secret: KeyRoundIcon,
	json_secret: KeyRoundIcon,
	model_list: BoxesIcon,
	model_prices: CoinsIcon,
};

const SERVICE_ACCOUNT_TEXTAREA_ROWS = 5;
const MODEL_PRICES_TEXTAREA_ROWS = 3;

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

async function readChosenFile(
	event: ChangeEvent<HTMLInputElement>,
): Promise<string | null> {
	const file = event.target.files?.[0];
	return file ? file.text() : null;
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
	const label = `${field.label}${field.required ? "" : " (optional)"}`;

	if (field.kind === "model_prices") {
		return (
			<div className="field">
				<Label htmlFor={inputId} icon={FIELD_ICONS[field.kind]}>
					{label}
				</Label>
				<Textarea
					id={inputId}
					rows={MODEL_PRICES_TEXTAREA_ROWS}
					spellCheck={false}
					value={settingValue}
					placeholder={field.placeholder ?? undefined}
					onChange={(event) => onSettingChange(field.name, event.target.value)}
				/>
				<p className="hint">
					USD per million tokens, input / output, one model per line. Leave a
					model out and its cost stays unknown.
				</p>
			</div>
		);
	}

	if (!isSecretField(field)) {
		return (
			<div className="field">
				<Label htmlFor={inputId} icon={FIELD_ICONS[field.kind]}>
					{label}
				</Label>
				<Input
					id={inputId}
					type={field.kind === "url" ? "url" : "text"}
					value={settingValue}
					placeholder={field.placeholder ?? undefined}
					required={field.required}
					onChange={(event) => onSettingChange(field.name, event.target.value)}
				/>
				{field.kind === "model_list" && (
					<p className="hint">
						The ids this endpoint serves, separated by commas. The first one
						answers the test question.
					</p>
				)}
			</div>
		);
	}

	const placeholder = secretPlaceholderFor(field, secretHint, isCleared);
	return (
		<div className="field">
			<Label htmlFor={inputId} icon={FIELD_ICONS[field.kind]}>
				{label}
			</Label>
			{field.kind === "json_secret" ? (
				<>
					<Textarea
						id={inputId}
						rows={SERVICE_ACCOUNT_TEXTAREA_ROWS}
						spellCheck={false}
						value={secretValue}
						placeholder={placeholder ?? "Paste the service account JSON"}
						disabled={!secretsStorageAvailable}
						onChange={(event) => onSecretChange(field.name, event.target.value)}
					/>
					<input
						type="file"
						accept="application/json,.json"
						aria-label={`Load ${field.label} from a file`}
						disabled={!secretsStorageAvailable}
						onChange={(event) =>
							void readChosenFile(event).then(
								(fileText) =>
									fileText !== null && onSecretChange(field.name, fileText),
							)
						}
					/>
				</>
			) : (
				<Input
					id={inputId}
					type="password"
					autoComplete="off"
					value={secretValue}
					placeholder={placeholder}
					disabled={!secretsStorageAvailable}
					onChange={(event) => onSecretChange(field.name, event.target.value)}
				/>
			)}
			{canClear && (
				<Button
					type="button"
					variant="text"
					onClick={() => onSecretClear(field.name)}
				>
					<EraserIcon size={14} aria-hidden="true" />
					Clear saved value
				</Button>
			)}
			{secretsStorageAvailable && (
				<p className="hint">
					Stored encrypted on the server. It is not shown again after you save.
				</p>
			)}
		</div>
	);
}
