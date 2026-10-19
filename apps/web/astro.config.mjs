// @ts-check
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import { loadEnv } from 'vite';

// rag-backend has no CORS middleware, so the browser talks to /api and the dev
// server forwards it. Point RAG_API_URL (in .env) at wherever uvicorn listens.
// The proxy only exists in `astro dev`. Shell variables win over .env.
// RAG_ADMIN_API_TOKEN stays server-side: the proxy adds it to every request, so it never
// reaches the browser bundle.
const { RAG_API_URL = 'http://localhost:8000', RAG_ADMIN_API_TOKEN = '' } = loadEnv('development', '.', '');

// https://astro.build/config
export default defineConfig({
	integrations: [react()],
	vite: {
		plugins: [tailwindcss()],
		server: {
			proxy: {
				'/api': {
					target: RAG_API_URL,
					changeOrigin: true,
					rewrite: (path) => path.replace(/^\/api/, ''),
					headers: RAG_ADMIN_API_TOKEN ? { Authorization: `Bearer ${RAG_ADMIN_API_TOKEN}` } : {},
				},
			},
		},
	},
});
