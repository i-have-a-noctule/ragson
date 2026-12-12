/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// ragson_server has no CORS middleware, so the browser talks to /api and the dev server forwards it.
// Same-origin calls also keep the session cookie first-party.
const { RAG_API_URL = "http://localhost:8000" } = loadEnv(
	"development",
	import.meta.dirname,
	"",
);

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
		strictPort: true,
		proxy: {
			"/api": {
				target: RAG_API_URL,
				changeOrigin: true,
				rewrite: (path) => path.replace(/^\/api/, ""),
			},
		},
	},
	test: {
		environment: "jsdom",
		setupFiles: ["./src/test/setup.ts"],
	},
});
