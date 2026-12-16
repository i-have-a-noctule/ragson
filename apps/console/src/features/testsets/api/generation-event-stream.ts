import { useEffect, useState } from "react";
import {
	MAX_GENERATION_EVENTS,
	type NumberedGenerationEvent,
	parseGenerationEvent,
} from "../model/generation-events";

// Wire contract with the events route of ragson_server/api/testsets/router.py.
const GENERATION_EVENT_NAME = "generation";
const SETTLED_EVENT_NAME = "settled";
// A stream that the server refused (a restart, a resume that has not run yet) opens again.
const REOPEN_DELAY_MS = 5000;

const eventsPath = (generationId: string) =>
	`/api/testsets/generations/${encodeURIComponent(generationId)}/events`;

/**
 * The live activity of a generation, pushed by the server. The one stream of the console: the
 * browser reconnects on its own and sends Last-Event-ID, so a dropped stream misses no event.
 */
export function useGenerationEvents(
	generationId: string,
): NumberedGenerationEvent[] {
	const [events, setEvents] = useState<NumberedGenerationEvent[]>([]);
	useEffect(() => {
		let source: EventSource | undefined;
		let reopenTimer: ReturnType<typeof setTimeout> | undefined;
		const open = () => {
			setEvents([]);
			const opened = new EventSource(eventsPath(generationId));
			source = opened;
			opened.addEventListener(GENERATION_EVENT_NAME, (message) => {
				const event = parseGenerationEvent(message.data);
				if (event)
					setEvents((current) =>
						[...current, { number: message.lastEventId, event }].slice(
							-MAX_GENERATION_EVENTS,
						),
					);
			});
			opened.addEventListener(SETTLED_EVENT_NAME, () => opened.close());
			opened.addEventListener("error", () => {
				if (opened.readyState === EventSource.CLOSED)
					reopenTimer = setTimeout(open, REOPEN_DELAY_MS);
			});
		};
		open();
		return () => {
			clearTimeout(reopenTimer);
			source?.close();
		};
	}, [generationId]);
	return events;
}
