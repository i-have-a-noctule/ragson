/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// rag_server has no CORS middleware, so the browser talks to /api and the dev server forwards it.
// RAG_ADMIN_API_TOKEN stays server-side: the proxy adds it, so it never reaches the bundle.
const { RAG_API_URL = "http://localhost:8000", RAG_ADMIN_API_TOKEN = "" } =
	loadEnv("development", import.meta.dirname, "");

export default defineConfig({
	resolve: { tsconfigPaths: true },
	plugins: [
		devtools(),
		tailwindcss(),
		tanstackRouter({ target: "react", autoCodeSplitting: true }),
		viteReact(),
	],
	server: {
		port: 5174,
		// Fail on a busy port instead of moving to the next one, away from the URL `make dev` reports.
		strictPort: true,
		proxy: {
			"/api": {
				target: RAG_API_URL,
				changeOrigin: true,
				rewrite: (path) => path.replace(/^\/api/, ""),
				headers: RAG_ADMIN_API_TOKEN
					? { Authorization: `Bearer ${RAG_ADMIN_API_TOKEN}` }
					: {},
			},
		},
	},
	test: {
		environment: "jsdom",
		setupFiles: ["./src/test/setup.ts"],
	},
});
