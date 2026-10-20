// Fails if src/features/playground/model/answer-prompt.ts drifts from AnswerPrompt in packages/rag-sdk/src/rag_sdk/strategies/prompts.py.
// Run: pnpm check:prompt  (needs uv)
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { buildAnswerPrompt } from '../src/features/playground/model/answer-prompt.ts';

const repositoryRoot = new URL('../../../', import.meta.url).pathname;
const query = '¿Qué es la búsqueda híbrida? 🔎';
// Both sides render this local date; JavaScript months are zero-based.
const date = new Date(2026, 2, 5, 12);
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
from datetime import datetime
from rag_sdk.strategies.prompts import AnswerPrompt, answer_prompt_request
from rag_sdk.strategies.schemas import AnswerRequest
payload = json.load(sys.stdin)
request = AnswerRequest.model_validate({"question": payload["query"], "chunks": payload["chunks"]})
prompt = AnswerPrompt().generate(answer_prompt_request(request.question, request.chunks), now=datetime(2026, 3, 5, 12))
json.dump({"user": prompt}, sys.stdout)
`;
const output = execFileSync('uv', ['run', '--quiet', 'python', '-c', python], {
	cwd: repositoryRoot,
	input: JSON.stringify({ query, chunks }),
	encoding: 'utf8',
	// Bypasses the editable-install .pth, which macOS can hide from the venv.
	env: { ...process.env, PYTHONPATH: 'packages/rag-sdk/src' },
});
const expected = JSON.parse(output);

assert.equal(buildAnswerPrompt(query, chunks, date), expected.user, 'answer prompt drifted');
console.log('answer prompt matches rag-backend');
