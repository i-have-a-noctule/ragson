/*
 * The vendor marks of the site: the official SVGs in public/logos, copied from the console
 * (apps/console/public/logos). A "mono" mark is drawn in the current text colour, so black
 * ink stays visible on the dark page; a "color" mark keeps its own colours. The tones match the
 * console's provider-logos.ts, storage-logos.ts and mcp-hosts.ts.
 */

import type { IconName } from "../icons/icon-drawings";

export type LogoTone = "mono" | "color";

export interface Logo {
	name: string;
	file: string;
	tone: LogoTone;
}

const mono = (name: string, file: string): Logo => ({ name, file: `/logos/${file}.svg`, tone: "mono" });
const color = (name: string, file: string): Logo => ({ name, file: `/logos/${file}.svg`, tone: "color" });

export const LOGOS = {
	openai: mono("OpenAI", "openai"),
	// The icon of the Codex app, which people know as the subscription of OpenAI.
	chatgptSubscription: color("ChatGPT subscription", "codex"),
	opencode: mono("OpenCode Go", "opencode"),
	// The mark of TypeSafe AI, from typesafe.ai/blog/introducing-system-one-models-and-jev.
	jev: mono("Jev", "jev"),
	anthropic: mono("Anthropic", "anthropic"),
	claude: color("Claude", "claude"),
	gemini: color("Google Gemini", "gemini"),
	xai: mono("xAI", "xai"),
	mistral: color("Mistral", "mistral"),
	deepseek: color("DeepSeek", "deepseek"),
	groq: mono("Groq", "groq"),
	cerebras: color("Cerebras", "cerebras"),
	cohere: color("Cohere", "cohere"),
	together: color("Together AI", "together"),
	fireworks: mono("Fireworks AI", "fireworks"),
	zai: mono("Z.ai", "z-ai"),
	jina: mono("Jina AI", "jina"),
	voyage: mono("Voyage AI", "voyage"),
	azureOpenai: color("Azure OpenAI", "azure-openai"),
	azureAi: color("Azure AI Foundry", "azure-ai"),
	bedrock: color("AWS Bedrock", "bedrock"),
	aws: color("AWS", "aws"),
	vertexAi: color("Google Vertex AI", "vertex-ai"),
	openrouter: mono("OpenRouter", "openrouter"),
	vercel: mono("Vercel AI Gateway", "vercel"),
	ollama: mono("Ollama", "ollama"),
	huggingFace: color("Hugging Face", "hugging-face"),
	baai: mono("BAAI", "baai"),
	qwen: color("Qwen", "qwen"),
	microsoft: color("Microsoft", "microsoft"),
	meta: color("Meta", "meta"),
	google: color("Google", "google"),
	chroma: color("Chroma", "chroma"),
	qdrant: color("Qdrant", "qdrant"),
	postgresql: color("PostgreSQL", "postgresql"),
	weaviate: color("Weaviate", "weaviate"),
	pinecone: mono("Pinecone", "pinecone"),
	elasticsearch: color("Elasticsearch", "elasticsearch"),
	opensearch: color("OpenSearch", "opensearch"),
	milvus: color("Milvus", "milvus"),
	lancedb: mono("LanceDB", "lancedb"),
	sqlite: mono("SQLite", "sqlite"),
	neo4j: color("Neo4j", "neo4j"),
	memgraph: color("Memgraph", "memgraph"),
	falkordb: color("FalkorDB", "falkordb"),
	ladybug: color("LadybugDB", "ladybug"),
	claudeCode: color("Claude Code", "claude-code"),
	claudeDesktop: color("Claude Desktop", "claude"),
	cursor: mono("Cursor", "cursor"),
	codex: mono("Codex CLI", "openai"),
	geminiCli: color("Gemini CLI", "gemini"),
	copilot: mono("GitHub Copilot CLI", "github-copilot"),
	github: mono("GitHub", "github"),
	// The mark of the Model Context Protocol, from cdn.simpleicons.org/modelcontextprotocol.
	mcp: mono("MCP", "mcp"),
} satisfies Record<string, Logo>;

export type LogoKey = keyof typeof LOGOS;

/** The markup of one mark. It is decorative: the name next to it is the label. */
export function logoHtml(key: LogoKey, className = ""): string {
	const logo = LOGOS[key];
	if (logo.tone === "color") return `<img class="logo ${className}" src="${logo.file}" alt="" aria-hidden="true" loading="lazy" />`;
	return `<span class="logo ${className}" data-tone="mono" style="--logo-url:url('${logo.file}')" aria-hidden="true"></span>`;
}

/**
 * The provider types of the server's provider catalog (apps/server/src/ragson_server/infrastructure/
 * catalogs/provider_catalog.py), with its display names and in its order. A type with no official
 * mark in public/logos shows a Ragson icon instead.
 */
/** The model providers of the server catalog. `endpoint` marks a connection type that is not one vendor. */
export const PROVIDERS: readonly { label: string; logo?: LogoKey; icon?: IconName; endpoint?: true }[] = [
	{ label: "OpenRouter", logo: "openrouter" },
	{ label: "ChatGPT subscription", logo: "chatgptSubscription", endpoint: true },
	{ label: "OpenCode Go", logo: "opencode", endpoint: true },
	{ label: "Ollama Cloud", logo: "ollama", endpoint: true },
	{ label: "Vercel AI Gateway", logo: "vercel" },
	{ label: "OpenAI", logo: "openai" },
	{ label: "Anthropic", logo: "anthropic" },
	{ label: "Google AI Studio", logo: "gemini" },
	{ label: "xAI", logo: "xai" },
	{ label: "Cerebras", logo: "cerebras" },
	{ label: "Groq", logo: "groq" },
	{ label: "Mistral", logo: "mistral" },
	{ label: "DeepSeek", logo: "deepseek" },
	{ label: "Z.ai", logo: "zai" },
	{ label: "Together AI", logo: "together" },
	{ label: "Fireworks AI", logo: "fireworks" },
	{ label: "Cohere", logo: "cohere" },
	{ label: "Jina AI", logo: "jina" },
	{ label: "Voyage AI", logo: "voyage" },
	{ label: "Jev", logo: "jev" },
	{ label: "Azure OpenAI", logo: "azureOpenai" },
	{ label: "Azure AI Foundry", logo: "azureAi" },
	{ label: "AWS Bedrock", logo: "bedrock" },
	{ label: "Google Vertex AI", logo: "vertexAi" },
	{ label: "Ollama", logo: "ollama" },
	{ label: "OpenAI-compatible", icon: "cloud", endpoint: true },
	{ label: "Anthropic-compatible", icon: "cloud", endpoint: true },
	{ label: "Local", logo: "huggingFace", endpoint: true },
];

export const STORES: readonly { key: LogoKey; label: string; role: string }[] = [
	{ key: "chroma", label: "Chroma", role: "Vector" },
	{ key: "qdrant", label: "Qdrant", role: "Vector" },
	{ key: "postgresql", label: "pgvector", role: "Vector" },
	{ key: "weaviate", label: "Weaviate", role: "Vector" },
	{ key: "pinecone", label: "Pinecone", role: "Vector" },
	{ key: "elasticsearch", label: "Elasticsearch", role: "Vector" },
	{ key: "opensearch", label: "OpenSearch", role: "Vector" },
	{ key: "milvus", label: "Milvus", role: "Vector" },
	{ key: "lancedb", label: "LanceDB", role: "Vector" },
	{ key: "aws", label: "AWS S3 Vectors", role: "Vector" },
	{ key: "memgraph", label: "Memgraph", role: "Graph" },
	{ key: "neo4j", label: "Neo4j", role: "Graph" },
	{ key: "falkordb", label: "FalkorDB", role: "Graph" },
	{ key: "ladybug", label: "LadybugDB", role: "Graph" },
	{ key: "sqlite", label: "SQLite FTS5", role: "BM25" },
	{ key: "elasticsearch", label: "Elasticsearch BM25", role: "BM25" },
	{ key: "opensearch", label: "OpenSearch BM25", role: "BM25" },
];

