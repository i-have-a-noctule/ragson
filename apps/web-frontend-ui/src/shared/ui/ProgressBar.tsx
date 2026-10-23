import { PERCENT_MAX } from "@/shared/lib/progress";

interface ProgressBarProps {
	percent: number | null;
	label: string;
	caption: string;
	message?: string;
}

export function ProgressBar({
	percent,
	label,
	caption,
	message,
}: ProgressBarProps) {
	const isIndeterminate = percent === null;
	const roundedPercent = isIndeterminate ? undefined : Math.round(percent);
	return (
		<div className="progress-bar">
			<div
				className="progress-bar-track"
				role="progressbar"
				aria-label={label}
				aria-valuemin={0}
				aria-valuemax={PERCENT_MAX}
				aria-valuenow={roundedPercent}
				aria-valuetext={caption}
				data-indeterminate={isIndeterminate || undefined}
			>
				<span
					className="progress-bar-fill"
					style={{ "--progress-percent": `${roundedPercent ?? 0}%` }}
				/>
			</div>
			<p className="progress-bar-caption">{caption}</p>
			{message && (
				<p className="progress-bar-message" aria-hidden="true">
					{message}
				</p>
			)}
		</div>
	);
}
