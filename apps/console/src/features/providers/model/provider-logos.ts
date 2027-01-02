import type { BrandLogoAsset } from "@/shared/ui/BrandLogo";
import { modelCreatorOf } from "./provider-popularity";
import type { ProviderType } from "./provider-types";

const mono = (name: string): BrandLogoAsset => ({
	file: `${name}.svg`,
	tone: "mono",
});
const color = (name: string): BrandLogoAsset => ({
	file: `${name}.svg`,
	tone: "color",
});

// TypeSafe publishes its mark only as a PNG.
const typesafe: BrandLogoAsset = { file: "typesafe.png", tone: "color" };

// Compatible endpoints speak the OpenAI or Anthropic API, so they carry that API's mark.
// Local models are downloaded from Hugging Face.
export const PROVIDER_LOGOS: Record<ProviderType, BrandLogoAsset> = {
	openrouter: mono("openrouter"),
	vercel_ai_gateway: mono("vercel"),
	openai: mono("openai"),
	chatgpt_plan: color("codex"),
	opencode_go: mono("opencode"),
	ollama_cloud: mono("ollama"),
	anthropic: mono("anthropic"),
	gemini: color("gemini"),
	xai: mono("xai"),
	cerebras: color("cerebras"),
	groq: mono("groq"),
	mistral: color("mistral"),
	deepseek: color("deepseek"),
	zai: mono("z-ai"),
	together_ai: color("together"),
	fireworks_ai: mono("fireworks"),
	cohere: color("cohere"),
	jina_ai: mono("jina"),
	voyage: mono("voyage"),
	typesafe,
	azure_openai: color("azure-openai"),
	azure_ai: color("azure-ai"),
	bedrock: color("bedrock"),
	vertex_ai: color("vertex-ai"),
	ollama: mono("ollama"),
	openai_compatible: mono("openai"),
	anthropic_compatible: mono("anthropic"),
	local: color("hugging-face"),
	docling: color("docling"),
	llamaparse: color("llamaindex"),
	azure_document_intelligence: color("azure-document-intelligence"),
};

export const MODEL_CREATOR_LOGOS: Readonly<Record<string, BrandLogoAsset>> = {
	openai: mono("openai"),
	anthropic: mono("anthropic"),
	google: color("google"),
	"meta-llama": color("meta"),
	meta: color("meta"),
	mistralai: color("mistral"),
	mistral: color("mistral"),
	"x-ai": mono("xai"),
	spacexai: mono("xai"),
	deepseek: color("deepseek"),
	qwen: color("qwen"),
	"z-ai": mono("z-ai"),
	zai: mono("z-ai"),
	moonshotai: mono("moonshot"),
	minimax: color("minimax"),
	cohere: color("cohere"),
	amazon: color("aws"),
	microsoft: color("microsoft"),
	nvidia: color("nvidia"),
	perplexity: color("perplexity"),
	ai21: mono("ai21"),
	"bytedance-seed": color("bytedance"),
	bytedance: color("bytedance"),
	tencent: color("tencent"),
	alibaba: color("alibaba"),
	baidu: color("baidu"),
	stepfun: color("stepfun"),
	nousresearch: mono("nous-research"),
	"ibm-granite": mono("ibm"),
	liquid: mono("liquid"),
	upstage: color("upstage"),
	cloudflare: color("cloudflare"),
	voyageai: mono("voyage"),
	voyage: mono("voyage"),
	baai: mono("baai"),
	"sentence-transformers": color("hugging-face"),
	elevenlabs: mono("elevenlabs"),
	recraft: mono("recraft"),
	"black-forest-labs": mono("black-forest-labs"),
	bfl: mono("black-forest-labs"),
	"aion-labs": color("aion-labs"),
	typesafe,
	"typesafe-ai": typesafe,
	togethercomputer: color("together"),
};

export const modelCreatorLogo = (creator: string): BrandLogoAsset | null =>
	MODEL_CREATOR_LOGOS[creator] ?? null;

/** The mark of the model's maker when its id names one (`openai/...`), else the mark of the provider that serves it. */
export function modelLogo(
	modelId: string,
	providerType: ProviderType | null = null,
): BrandLogoAsset | null {
	const creator = modelCreatorOf(modelId);
	const creatorLogo = creator ? modelCreatorLogo(creator) : null;
	return creatorLogo ?? (providerType ? PROVIDER_LOGOS[providerType] : null);
}

const PROVIDER_TYPES = new Set<string>(Object.keys(PROVIDER_LOGOS));

/** A provider type read from a saved record, which the wire types as a plain string. */
export const isProviderType = (value: string): value is ProviderType =>
	PROVIDER_TYPES.has(value);
