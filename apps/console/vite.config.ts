import tailwindcss from "@tailwindcss/vite";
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
		tailwindcss(),
		tanstackRouter({ target: "react", autoCodeSplitting: true }),
		viteReact(),
	],
	server: {
		// OpenAI returns a ChatGPT sign-in to 127.0.0.1, never to localhost.
		host: "127.0.0.1",
		port: 5174,
		strictPort: true,
		proxy: {
			"/auth/callback": {
				target: RAG_API_URL,
				rewrite: (path) =>
					path.replace("/auth/callback", "/providers/chatgpt-plan/callback"),
			},
			"/api": {
				target: RAG_API_URL,
				changeOrigin: true,
				rewrite: (path) => path.replace(/^\/api/, ""),
			},
		},
	},
});
