import { PauseIcon, PlayIcon, RotateCcwIcon } from "@/shared/ui/icons";

export type PlaybackState = "play" | "pause" | "replay";

const PLAYBACK_LABELS: Record<PlaybackState, string> = {
	pause: "Pause",
	replay: "Replay",
	play: "Play",
};

const PLAYBACK_ICONS = {
	pause: PauseIcon,
	replay: RotateCcwIcon,
	play: PlayIcon,
};

export function playbackStateOf(
	isPlaying: boolean,
	isAtEnd: boolean,
): PlaybackState {
	if (isPlaying) return "pause";
	return isAtEnd ? "replay" : "play";
}

export const playbackLabelOf = (playbackState: PlaybackState) =>
	PLAYBACK_LABELS[playbackState];

export function PlaybackLabel({
	playbackState,
}: {
	playbackState: PlaybackState;
}) {
	const Icon = PLAYBACK_ICONS[playbackState];
	return (
		<>
			<Icon aria-hidden="true" />
			<span>{PLAYBACK_LABELS[playbackState]}</span>
		</>
	);
}
