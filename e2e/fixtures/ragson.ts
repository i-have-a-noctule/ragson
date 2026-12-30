import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import {
	type APIRequestContext,
	test as base,
	expect,
	type Page,
} from "@playwright/test";

export { expect } from "@playwright/test";

const BLOCKING_IMPACTS = new Set(["serious", "critical"]);
export const PROVIDER = "env:openai_compatible";

export const uniqueName = (name: string) =>
	`${name} ${randomBytes(4).toString("hex")}`;

interface ExperimentRequest {
	name: string;
	knowledgeBaseId: string;
	testsetId: string;
	contenders: Record<string, { connectionId: string; model: string }>;
}

type Json = Record<string, unknown>;

/** The server behind the console, for the records that a test needs and does not check. */
export class RagsonApi {
	constructor(private readonly request: APIRequestContext) {}

	async get<Answer>(path: string): Promise<Answer> {
		const response = await this.request.get(`/api${path}`);
		expect(response.ok(), await response.text()).toBe(true);
		return response.json();
	}

	async post<Answer>(path: string, data: Json = {}): Promise<Answer> {
		const response = await this.request.post(`/api${path}`, { data });
		expect(response.ok(), await response.text()).toBe(true);
		return response.json();
	}

	/** A knowledge base with one document and a ready default index. */
	async createKnowledgeBase(): Promise<string> {
		const id = uniqueName("refunds").replace(" ", "_");
		const draft = `/knowledge-bases/${id}/draft`;
		const upload = await this.request.post(`/api${draft}`, {
			multipart: {
				files: {
					name: "refunds.md",
					mimeType: "text/markdown",
					buffer: Buffer.from("# Refunds\n\nA refund takes five days."),
				},
			},
		});
		expect(upload.ok(), await upload.text()).toBe(true);
		await expect
			.poll(async () => (await this.get<{ status: string }>(draft)).status)
			.toBe("ready");
		await this.post(`${draft}/publish`);
		await this.post(`/knowledge-bases/${id}/indexes`, {
			chunking: { chunker: "recursive" },
		});
		await expect
			.poll(async () => {
				const indexes = await this.get<{ status: string }[]>(
					`/knowledge-bases/${id}/indexes`,
				);
				return indexes.map((index) => index.status);
			})
			.toEqual(["ready"]);
		return id;
	}

	async createTestset(knowledgeBaseId: string): Promise<string> {
		const testset = await this.post<{ testset_id: string }>("/testsets", {
			name: `Questions of ${knowledgeBaseId}`,
			knowledge_base_ids: [knowledgeBaseId],
			cases: [
				{
					question: "How long does a refund take?",
					expected_answer: "Five days.",
				},
			],
		});
		return testset.testset_id;
	}

	/** Another connection to WireMock, in one of its scenarios (`TESTS.md`). */
	async connectProvider(scenario: string, key: string): Promise<string> {
		const connection = await this.post<{ connection_id: string }>(
			"/providers/connections",
			{
				provider_type: "openai_compatible",
				display_name: uniqueName("Team provider"),
				enabled_capabilities: ["llm"],
				settings: {
					api_base: `http://wiremock:8080/lanes/e2e/${scenario}/v1`,
					models: "careful",
				},
				secrets: { api_key: key },
			},
		);
		return connection.connection_id;
	}

	/** Starts an experiment and waits until it settles. */
	async runExperiment(experiment: ExperimentRequest): Promise<string> {
		const { experiment_id: id } = await this.post<{ experiment_id: string }>(
			"/experiments",
			{
				name: experiment.name,
				knowledge_base_id: experiment.knowledgeBaseId,
				testset_id: experiment.testsetId,
				contenders: Object.entries(experiment.contenders).map(
					([contenderId, { connectionId, model }]) => ({
						contender_id: contenderId,
						name: contenderId,
						strategy: "simple",
						providers: { llm: { connection_id: connectionId, model } },
					}),
				),
				// The hallucination check downloads a local model.
				scoring: { hallucination_check: false },
			},
		);
		await expect
			.poll(
				async () =>
					(await this.get<{ status: string }>(`/experiments/${id}`)).status,
			)
			.not.toMatch(/pending|running|queued/);
		return id;
	}
}

export async function expectNoSeriousViolation(page: Page): Promise<void> {
	const { violations } = await new AxeBuilder({ page }).analyze();
	const blocking = violations
		.filter(({ impact }) => BLOCKING_IMPACTS.has(impact ?? ""))
		.map(({ id, nodes }) => ({
			rule: id,
			elements: nodes.map((node) => node.html.slice(0, 200)),
		}));
	expect(blocking).toEqual([]);
}

export const test = base.extend<{ api: RagsonApi }>({
	api: async ({ context }, use) => {
		await use(new RagsonApi(context.request));
	},
});
