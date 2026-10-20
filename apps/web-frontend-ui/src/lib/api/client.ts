import createClient from "openapi-fetch";

import type { paths } from "./schema.gen";

// The dev server proxies /api to rag_server (see vite.config.ts).
export const api = createClient<paths>({ baseUrl: "/api" });
