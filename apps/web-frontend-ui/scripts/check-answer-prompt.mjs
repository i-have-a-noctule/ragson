// Fails if src/features/playground/model/answer-prompt.ts drifts from packages/rag-sdk/src/rag_sdk/strategies/answer_generator.py.
// Run: pnpm check:prompt  (needs uv)
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { ANSWER_SYSTEM_PROMPT, buildAnswerPrompt } from '../src/features/playground/model/answer-prompt.ts';

const repositoryRoot = new URL('../../../', import.meta.url).pathname;
const query = '¿Qué es la búsqueda híbrida? 🔎';
const concept = (overrides) => ({
	title: null, concept_type: 'concept', status: 'stable', trust_tier: 'unverified',
	tags: [], source_ids: [], stale_after: null, is_stale: false, ...overrides,
});
const signals = {
	retrieval_score: null, graph_hops: null, evidence_verdict: null, evidence_reason: null,
	ranking_fallback: false, found_by: null,
};
const chunks = [
	{ chunk_id: 'a', knowledge_base_id: 'kb', concept_path: 'concepts/rag.md', ordinal: 0, heading_path: null,
	  text: 'Short passage.', content_hash: 'a', concept: concept({ title: 'RAG', trust_tier: 'human-reviewed' }),
	  score: 0.9, signals },
	{ chunk_id: 'b', knowledge_base_id: 'kb', concept_path: 'concepts/long.md', ordinal: 0, heading_path: 'Intro',
	  text: '🔎'.repeat(10) + 'x'.repeat(2000), content_hash: 'b', concept: concept({ is_stale: true }),
	  score: 0.5, signals },
	{ chunk_id: 'c', knowledge_base_id: 'kb', concept_path: 'guides/eval.md', ordinal: 0, heading_path: null,
	  text: 'Línea uno\nLínea dos', content_hash: 'c', concept: concept({ status: 'draft', trust_tier: 'machine-confirmed' }),
	  score: 0.1, signals },
];

const python = `
import json, sys
from rag_sdk.strategies.answer_generator import ANSWER_SYSTEM_PROMPT, answer_prompt
from rag_sdk.strategies.schemas import AnswerRequest
payload = json.load(sys.stdin)
request = AnswerRequest.model_validate({"question": payload["query"], "chunks": payload["chunks"]})
json.dump({"system": ANSWER_SYSTEM_PROMPT, "user": answer_prompt(request)}, sys.stdout)
`;
const output = execFileSync('uv', ['run', '--quiet', 'python', '-c', python], {
	cwd: repositoryRoot,
	input: JSON.stringify({ query, chunks }),
	encoding: 'utf8',
	// Bypasses the editable-install .pth, which macOS can hide from the venv.
	env: { ...process.env, PYTHONPATH: 'packages/rag-sdk/src' },
});
const expected = JSON.parse(output);

assert.equal(ANSWER_SYSTEM_PROMPT, expected.system, 'system prompt drifted');
assert.equal(buildAnswerPrompt(query, chunks), expected.user, 'user prompt drifted');
console.log('answer prompt matches rag-backend');
