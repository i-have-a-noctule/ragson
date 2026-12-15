import { useEffect, useRef } from "react";
import { ActivityIcon } from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import { useGenerationEvents } from "../api/generation-event-stream";
import { eventLine, eventTime } from "../model/generation-events";

/** What the agent does now, newest at the bottom; the list follows the newest event. */
export function GenerationActivity({ generationId }: { generationId: string }) {
	const events = useGenerationEvents(generationId);
	const listRef = useRef<HTMLOListElement>(null);
	useEffect(() => {
		const list = listRef.current;
		if (list && events.length > 0) list.scrollTop = list.scrollHeight;
	}, [events.length]);
	return (
		<Section
			icon={ActivityIcon}
			title="Activity"
			titleId="generation-activity-title"
		>
			{events.length === 0 ? (
				<p className="hint">The steps of the agent show here as it works.</p>
			) : (
				<ol
					ref={listRef}
					className="generation-activity scroll-visible"
					aria-labelledby="generation-activity-title"
					aria-live="polite"
				>
					{events.map(({ number, event }) => (
						<li key={number} className="generation-activity-row">
							<time className="generation-activity-time" dateTime={event.at}>
								{eventTime(event)}
							</time>
							<span>{eventLine(event)}</span>
						</li>
					))}
				</ol>
			)}
		</Section>
	);
}
