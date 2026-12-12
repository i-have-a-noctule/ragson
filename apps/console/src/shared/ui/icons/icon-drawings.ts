import type { IconDrawing } from "./icon-drawing";

export const flaskDrawing: IconDrawing = {
	name: "flask",
	parts: [
		{
			d: "M10 3h4v5.2l4.4 7.7a1.6 1.6 0 0 1-1.4 2.4H7a1.6 1.6 0 0 1-1.4-2.4L10 8.2Z",
			role: "shape",
			signal: false,
		},
		{ d: "M8.5 3h7", role: "line", signal: false },
		{ d: "M7.9 13h8.2", role: "detail", signal: true },
		{
			d: "M3 19.5c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3",
			role: "line",
			signal: false,
		},
	],
};

export const layersDrawing: IconDrawing = {
	name: "layers",
	parts: [
		{
			d: "M3 8.5c.6 1.3 2 2 4 2.3h10c2-.3 3.4-1 4-2.3-.6-1.3-2-2-4-2.3H7c-2 .3-3.4 1-4 2.3Z",
			role: "shape",
			signal: true,
		},
		{
			d: "M3 13c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3",
			role: "line",
			signal: false,
		},
		{
			d: "M3 17.5c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3",
			role: "line",
			signal: false,
		},
	],
};

export const databaseDrawing: IconDrawing = {
	name: "database",
	parts: [
		{
			d: "M5 6.5a7 2.5 0 0 1 14 0v11a7 2.5 0 0 1-14 0Z",
			role: "shape",
			signal: false,
		},
		{ d: "M5 6.5a7 2.5 0 0 0 14 0", role: "detail", signal: false },
		{ d: "M5 12a7 2.5 0 0 0 14 0", role: "detail", signal: true },
	],
};

export const slidersDrawing: IconDrawing = {
	name: "sliders",
	parts: [
		{ d: "M3 7h18", role: "line", signal: false },
		{ d: "M3 13h18", role: "line", signal: false },
		{ d: "M3 19h18", role: "line", signal: false },
		{ d: "M12.5 7a2.5 2.5 0 0 1 5 0Z", role: "shape", signal: false },
		{ d: "M5.5 13a2.5 2.5 0 0 1 5 0Z", role: "shape", signal: true },
		{ d: "M10.5 19a2.5 2.5 0 0 1 5 0Z", role: "shape", signal: false },
	],
};

export const plugDrawing: IconDrawing = {
	name: "plug",
	parts: [
		{ d: "M9 3v4", role: "line", signal: true },
		{ d: "M15 3v4", role: "line", signal: true },
		{ d: "M6 7h12v3.5a6 6 0 0 1-12 0Z", role: "shape", signal: false },
		{ d: "M12 16.5v2a2.5 2.5 0 0 0 2.5 2.5H19", role: "line", signal: false },
	],
};

export const serverDrawing: IconDrawing = {
	name: "server",
	parts: [
		{
			d: "M4.5 3.5h15a1.5 1.5 0 0 1 1.5 1.5v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 7.5V5a1.5 1.5 0 0 1 1.5-1.5Z",
			role: "shape",
			signal: false,
		},
		{
			d: "M4.5 11h15a1.5 1.5 0 0 1 1.5 1.5V15a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15v-2.5A1.5 1.5 0 0 1 4.5 11Z",
			role: "shape",
			signal: false,
		},
		{ d: "M7 6.25h.01", role: "detail", signal: true },
		{ d: "M7 13.75h.01", role: "detail", signal: true },
		{
			d: "M3 19c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3",
			role: "line",
			signal: false,
		},
	],
};

export const agentDrawing: IconDrawing = {
	name: "agent",
	parts: [
		{ d: "M9 7.5a3 3 0 0 1 6 0Z", role: "shape", signal: true },
		{
			d: "M5.5 7.5c0.43 0.97 1.45 1.48 2.9 1.7h7.2c1.45 -0.22 2.46 -0.73 2.9 -1.7",
			role: "line",
			signal: true,
		},
		{
			d: "M6.5 11.5h11a2 2 0 0 1 2 2V18a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 18v-4.5a2 2 0 0 1 2-2Z",
			role: "shape",
			signal: false,
		},
		{ d: "M9.5 15.25v1", role: "detail", signal: false },
		{ d: "M14.5 15.25v1", role: "detail", signal: false },
	],
};

export const checkDrawing: IconDrawing = {
	name: "check",
	parts: [
		{
			d: "M4.5 12.5l4.5 4.5c3.2-4.6 6.4-8 10.5-10.5",
			role: "line",
			signal: true,
		},
	],
};

export const alertDrawing: IconDrawing = {
	name: "alert",
	signalTone: "error",
	parts: [
		{
			d: "M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0 -18Z",
			role: "shape",
			signal: false,
		},
		{ d: "M12 7.5v5", role: "detail", signal: true },
		{ d: "M12 16.25v.01", role: "detail", signal: true },
	],
};

export const clockDrawing: IconDrawing = {
	name: "clock",
	parts: [
		{
			d: "M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0 -18Z",
			role: "shape",
			signal: false,
		},
		{ d: "M12 7.5V12l3 2", role: "detail", signal: true },
	],
};

export const gaugeDrawing: IconDrawing = {
	name: "gauge",
	parts: [
		{ d: "M4 14.5a8 8 0 0 1 16 0Z", role: "shape", signal: false },
		{ d: "M12 14.5l3.2-4.2", role: "detail", signal: true },
		{
			d: "M3 17c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3",
			role: "line",
			signal: false,
		},
	],
};

export const coinsDrawing: IconDrawing = {
	name: "coins",
	parts: [
		{ d: "M8 15.3A6 6 0 1 1 15.3 8", role: "line", signal: false },
		{
			d: "M14.5 8.5a6 6 0 1 1 0 12a6 6 0 1 1 0 -12Z",
			role: "shape",
			signal: true,
		},
		{ d: "M14.5 12v5", role: "detail", signal: false },
	],
};

export const hashDrawing: IconDrawing = {
	name: "hash",
	parts: [
		{ d: "M9.5 4L8 20", role: "line", signal: false },
		{ d: "M16 4l-1.5 16", role: "line", signal: false },
		{ d: "M4.5 9h15.5", role: "line", signal: true },
		{ d: "M4 15h15.5", role: "line", signal: false },
	],
};

export const documentDrawing: IconDrawing = {
	name: "document",
	parts: [
		{
			d: "M6.5 3h7.5l5 5v11.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3Z",
			role: "shape",
			signal: false,
		},
		{ d: "M14 3v3.5a1.5 1.5 0 0 0 1.5 1.5H19", role: "detail", signal: false },
		{ d: "M8.5 12.5h7", role: "detail", signal: true },
		{ d: "M8.5 16h4.5", role: "detail", signal: false },
	],
};

export const playDrawing: IconDrawing = {
	name: "play",
	parts: [
		{
			d: "M7.5 5.2v13.6a1 1 0 0 0 1.5.86l10.6-6.8a1 1 0 0 0 0-1.72L9 4.34a1 1 0 0 0-1.5.86Z",
			role: "shape",
			signal: true,
		},
	],
};

export const plusDrawing: IconDrawing = {
	name: "plus",
	parts: [
		{ d: "M12 5v14", role: "line", signal: false },
		{ d: "M5 12h14", role: "line", signal: true },
	],
};

export const arrowRightDrawing: IconDrawing = {
	name: "arrow-right",
	parts: [
		{ d: "M4.5 12h15", role: "line", signal: false },
		{ d: "M13.5 6l6 6-6 6", role: "line", signal: true },
	],
};

export const refreshDrawing: IconDrawing = {
	name: "refresh",
	parts: [
		{
			d: "M3.5 12a8.5 8.5 0 0 1 14.7-5.8l2.3 2.3",
			role: "line",
			signal: false,
		},
		{ d: "M20.5 3.5v5h-5", role: "line", signal: true },
		{
			d: "M20.5 12a8.5 8.5 0 0 1-14.7 5.8l-2.3-2.3",
			role: "line",
			signal: false,
		},
		{ d: "M8.5 15.5h-5v5", role: "line", signal: true },
	],
};

export const sparklesDrawing: IconDrawing = {
	name: "sparkles",
	parts: [
		{
			d: "M10 3.5c.6 3.6 2.4 5.4 6 6-3.6.6-5.4 2.4-6 6-.6-3.6-2.4-5.4-6-6 3.6-.6 5.4-2.4 6-6Z",
			role: "shape",
			signal: false,
		},
		{
			d: "M17.5 14c.3 1.6 1 2.2 2.5 2.5-1.5.3-2.2.9-2.5 2.5-.3-1.6-1-2.2-2.5-2.5 1.5-.3 2.2-.9 2.5-2.5Z",
			role: "shape",
			signal: true,
		},
	],
};

export const trashDrawing: IconDrawing = {
	name: "trash",
	parts: [
		{ d: "M9.5 6.5a2.5 2.5 0 0 1 5 0Z", role: "shape", signal: true },
		{
			d: "M3.5 6.5c0.53 1.03 1.75 1.57 3.5 1.8h10c1.75 -0.23 2.98 -0.77 3.5 -1.8",
			role: "line",
			signal: true,
		},
		{
			d: "M6 10.5l.9 8.6a1.5 1.5 0 0 0 1.5 1.4h7.2a1.5 1.5 0 0 0 1.5-1.4l.9-8.6Z",
			role: "shape",
			signal: false,
		},
		{ d: "M10.5 13v4.5", role: "detail", signal: false },
		{ d: "M13.5 13v4.5", role: "detail", signal: false },
	],
};
