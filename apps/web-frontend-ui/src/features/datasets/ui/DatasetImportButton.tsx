import { useNavigate } from "@tanstack/react-router";
import { type ChangeEvent, useRef, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { Alert } from "@/shared/ui/Alert";
import { useImportDataset } from "../api/dataset-mutations";
import { parseDatasetFile } from "../model/dataset-cases";

export function DatasetImportButton() {
	const navigate = useNavigate();
	const importDataset = useImportDataset();
	const fileInput = useRef<HTMLInputElement>(null);
	const [isReading, setIsReading] = useState(false);
	const isImporting = isReading || importDataset.isPending;
	const [failureMessage, setFailureMessage] = useState<string | null>(null);

	const importChosenFile = async (event: ChangeEvent<HTMLInputElement>) => {
		const input = event.currentTarget;
		const chosenFile = input.files?.[0];
		if (!chosenFile) return;
		setIsReading(true);
		setFailureMessage(null);
		try {
			const fileRead = parseDatasetFile(await chosenFile.text());
			if (!fileRead.ok) {
				setFailureMessage(fileRead.message);
				return;
			}
			const dataset = await importDataset.mutateAsync(fileRead.datasetFile);
			await navigate({
				to: "/datasets/$datasetId",
				params: { datasetId: dataset.dataset_id },
			});
		} catch (error) {
			setFailureMessage(messageOf(error, "Could not import the dataset."));
		} finally {
			input.value = "";
			setIsReading(false);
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
					{isImporting ? "Importing" : "Import JSON"}
				</button>
			</div>
			{failureMessage && <Alert>{failureMessage}</Alert>}
		</div>
	);
}
