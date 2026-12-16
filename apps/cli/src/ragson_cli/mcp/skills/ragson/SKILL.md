---
name: ragson
description: Run every Ragson workflow from a coding agent - build a knowledge base, build an index or an entity graph, make a testset, write an evaluator, compare RAG configurations and read the result. Use whenever the user works with Ragson through its MCP server.
---

# Ragson

Ragson compares RAG pipeline configurations on the same testset. Each workflow is one action file next to this one: read the file the user's request names, then follow it step by step.

| Action | File | When |
|---|---|---|
| Build a knowledge base | `actions/build-knowledge-base.md` | Documents that Ragson does not hold yet |
| Build an index | `actions/build-index.md` | A published knowledge base needs an index, or another chunking to compare |
| Build an entity graph | `actions/build-entity-graph.md` | The `entity_graph` architecture needs the graph of an index |
| Make a testset | `actions/make-testset.md` | No testset fits the questions of the user |
| Write an evaluator | `actions/write-evaluator.md` | A rule that correctness does not measure |
| Compare configurations | `actions/compare-configurations.md` | Which configuration answers best, at what latency and cost |
| Read an experiment result | `actions/read-experiment-result.md` | Who won, and why a contender lost a question |

## Rules for every action

1. **Confirm what the user already chose.** A prompt copied from the Ragson console lists the choices the user made there (a knowledge base, a chunker, a model). Use them as they are and confirm them in one line; never change them on your own.
2. **Ask the open decisions with your native question tool.** When a step needs a choice the user has not made (how many cases, which chunker, the name), ask it with the question tool of your host, one question per decision, with the options from `get_status` or the tool schema. Ask before the step that needs it, never in the middle of a paid run.
3. **Show paid work before it starts.** A tool that calls a model (testset generation, an experiment, a re-score, an entity graph with the API model) spends money: tell the user its size and wait for a yes.
4. **Give every console link.** Every tool that creates or tracks work returns a `ui_url` or a `review_url`. Give it to the user at once.
5. **Never ask for a secret in the chat.** Models, keys and stores are set in the console, never through these tools.
