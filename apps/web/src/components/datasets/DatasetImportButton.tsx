import { type ChangeEvent, useRef, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { importDataset, messageOf } from '@/lib/api';
import { readDatasetFile } from '@/lib/datasets/cases';
import type { Dataset } from '@/lib/datasets/schemas';

interface DatasetImportButtonProps {
	onImported: (dataset: Dataset) => void;
}

export function DatasetImportButton({ onImported }: DatasetImportButtonProps) {
	const fileInput = useRef<HTMLInputElement>(null);
	const [isImporting, setIsImporting] = useState(false);
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const importChosenFile = async (event: ChangeEvent<HTMLInputElement>) => {
		const input = event.currentTarget;
		const chosenFile = input.files?.[0];
		if (!chosenFile) return;
		setIsImporting(true);
		setFailureMessage(null);
		try {
			const fileRead = await readDatasetFile(chosenFile);
			if (!fileRead.ok) {
				setFailureMessage(fileRead.message);
				return;
			}
			onImported(await importDataset(fileRead.datasetFile));
		} catch (error) {
			setFailureMessage(messageOf(error, 'Could not import the dataset.'));
		} finally {
			input.value = '';
			setIsImporting(false);
		}
	};

	return (
		<div className="block">
			<div className="run-actions">
				<input
					ref={fileInput}
					type="file"
					accept="application/json,.json"
					hidden
					onChange={(event) => void importChosenFile(event)}
				/>
				<button
					type="button"
					className="btn btn-quiet"
					disabled={isImporting}
					aria-busy={isImporting || undefined}
					onClick={() => fileInput.current?.click()}
				>
					{isImporting ? 'Importing' : 'Import JSON'}
				</button>
			</div>
			{failureMessage && <Alert>{failureMessage}</Alert>}
		</div>
	);
}
