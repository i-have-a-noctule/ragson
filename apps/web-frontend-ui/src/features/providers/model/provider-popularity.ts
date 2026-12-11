import type { ProviderModelOption, ProviderType } from "./provider-types";

// Ordered by how widely each provider is used, so the common choices are always first.
export const PROVIDER_POPULARITY: readonly ProviderType[] = [
	"openai",
	"anthropic",
	"openrouter",
	"vercel_ai_gateway",
	"gemini",
	"vertex_ai",
	"azure_openai",
	"bedrock",
	"mistral",
	"xai",
	"deepseek",
	"zai",
	"groq",
	"typesafe",
	"cohere",
	"voyage",
	"together_ai",
	"fireworks_ai",
	"jina_ai",
	"cerebras",
	"azure_ai",
	"ollama",
	"openai_compatible",
	"anthropic_compatible",
	"local",
];

// OpenRouter and similar routers prefix every model id with the lab that made it.
export const MODEL_CREATOR_POPULARITY: readonly string[] = [
	"openai",
	"anthropic",
	"google",
	"meta-llama",
	"meta",
	"mistralai",
	"mistral",
	"x-ai",
	"spacexai",
	"deepseek",
	"qwen",
	"z-ai",
	"zai",
	"moonshotai",
	"minimax",
	"cohere",
	"amazon",
	"microsoft",
	"nvidia",
	"perplexity",
	"ai21",
	"bytedance-seed",
	"bytedance",
	"tencent",
	"alibaba",
	"baidu",
	"stepfun",
	"nousresearch",
	"ibm-granite",
	"liquid",
	"upstage",
	"cloudflare",
	"voyageai",
	"voyage",
	"baai",
	"sentence-transformers",
	"elevenlabs",
	"recraft",
	"black-forest-labs",
	"bfl",
	"aion-labs",
	"typesafe",
	"typesafe-ai",
];

export const MODEL_CREATOR_LABELS: Readonly<Record<string, string>> = {
	openai: "OpenAI",
	anthropic: "Anthropic",
	google: "Google",
	"meta-llama": "Meta",
	meta: "Meta",
	mistralai: "Mistral",
	mistral: "Mistral",
	"x-ai": "xAI",
	spacexai: "xAI",
	deepseek: "DeepSeek",
	qwen: "Qwen",
	"z-ai": "Z.ai",
	zai: "Z.ai",
	moonshotai: "Moonshot AI",
	minimax: "MiniMax",
	cohere: "Cohere",
	amazon: "Amazon",
	microsoft: "Microsoft",
	nvidia: "NVIDIA",
	perplexity: "Perplexity",
	ai21: "AI21 Labs",
	"bytedance-seed": "ByteDance Seed",
	bytedance: "ByteDance",
	tencent: "Tencent",
	alibaba: "Alibaba",
	baidu: "Baidu",
	stepfun: "StepFun",
	nousresearch: "Nous Research",
	"ibm-granite": "IBM Granite",
	liquid: "Liquid AI",
	upstage: "Upstage",
	cloudflare: "Cloudflare",
	voyageai: "Voyage AI",
	voyage: "Voyage AI",
	baai: "BAAI",
	"sentence-transformers": "Sentence Transformers",
	elevenlabs: "ElevenLabs",
	recraft: "Recraft",
	"black-forest-labs": "Black Forest Labs",
	bfl: "Black Forest Labs",
	"aion-labs": "Aion Labs",
	typesafe: "TypeSafe",
	"typesafe-ai": "TypeSafe",
	togethercomputer: "Together AI",
	inception: "Inception",
	baseten: "Baseten",
	respan: "Respan",
	"nace-ai": "Nace AI",
	scaledown: "ScaleDown",
	jaredpalmer: "Jared Palmer",
};

const CREATOR_SEPARATOR = "/";
// OpenRouter prefixes its moving "latest" aliases with "~" (~perplexity/pplx-decider-latest).
const ALIAS_MARKER = /^~/;

function popularityRank<Name>(ranking: readonly Name[], name: Name): number {
	const rank = ranking.indexOf(name);
	return rank === -1 ? ranking.length : rank;
}

export const compareProviderPopularity = (
	first: ProviderType,
	second: ProviderType,
) =>
	popularityRank(PROVIDER_POPULARITY, first) -
	popularityRank(PROVIDER_POPULARITY, second);

export function byProviderPopularity<Item>(
	items: readonly Item[],
	providerTypeOf: (item: Item) => ProviderType,
): Item[] {
	return [...items].sort((first, second) =>
		compareProviderPopularity(providerTypeOf(first), providerTypeOf(second)),
	);
}

export function modelCreatorOf(modelId: string): string | null {
	const routedId = modelId.replace(ALIAS_MARKER, "");
	const separatorIndex = routedId.indexOf(CREATOR_SEPARATOR);
	return separatorIndex > 0 ? routedId.slice(0, separatorIndex) : null;
}

export const modelCreatorLabel = (creator: string) =>
	MODEL_CREATOR_LABELS[creator] ?? creator;

export function modelCreatorsOf(
	options: readonly ProviderModelOption[],
): string[] {
	const modelCountByCreator = new Map<string, number>();
	for (const option of options) {
		const creator = modelCreatorOf(option.model);
		if (creator)
			modelCountByCreator.set(
				creator,
				(modelCountByCreator.get(creator) ?? 0) + 1,
			);
	}
	return [...modelCountByCreator.keys()].sort(
		(first, second) =>
			popularityRank(MODEL_CREATOR_POPULARITY, first) -
				popularityRank(MODEL_CREATOR_POPULARITY, second) ||
			(modelCountByCreator.get(second) ?? 0) -
				(modelCountByCreator.get(first) ?? 0) ||
			first.localeCompare(second),
	);
}

export const isFromCreator = (
	option: ProviderModelOption,
	creator: string | null,
) => creator === null || modelCreatorOf(option.model) === creator;

// Picking a maker swaps in its newest model, unless the chosen one is already theirs.
export function modelForMaker(
	currentModel: string,
	creator: string | null,
	options: readonly ProviderModelOption[],
): string {
	const keepsCurrentModel =
		creator === null || modelCreatorOf(currentModel) === creator;
	if (keepsCurrentModel) return currentModel;
	return (
		options.find((option) => isFromCreator(option, creator))?.model ??
		currentModel
	);
}
