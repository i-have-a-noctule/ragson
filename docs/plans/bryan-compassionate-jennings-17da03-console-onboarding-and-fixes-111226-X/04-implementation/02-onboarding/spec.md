# Onboarding

| | |
|---|---|
| **What changes** | A "Get started" block in the sidebar lists six setup steps, marks the done steps and links to the next screen. |
| **Who notices** | A new user of the console. |
| **Files** | 5 new · 4 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** A new user lands on Experiments, and New experiment is disabled with the hint "Needs a knowledge base with an index". Nothing tells the user the order of the setup.

**Proposed.** The sidebar shows "Get started 2 of 6" with the six steps. Each step reads its state from the API and links to the screen that does it. The block hides when all steps are done or when the user hides it.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/app/shell/onboarding-steps.ts` | `NEW` | `+118` | Pure `onboardingStepsOf(...)`: the six steps, their state and their link. |
| `apps/web-frontend-ui/src/app/shell/onboarding-steps.test.ts` | `NEW` | `~+120` | Vitest cases for each done rule and for the current step. |
| `apps/web-frontend-ui/src/app/shell/onboarding-state.ts` | `NEW` | `~+16` | `useOnboardingHidden()`: the browser flag `rag-arena.onboarding-hidden.v1`. |
| `apps/web-frontend-ui/src/app/shell/useOnboarding.ts` | `NEW` | `~+45` | Runs the queries and returns the steps, the done count and the hide action. |
| `apps/web-frontend-ui/src/app/shell/OnboardingBlock.tsx` | `NEW` | `~+90` | The rail block: heading, `Meter`, the ordered steps and a hide `IconButton`. |
| `apps/web-frontend-ui/src/app/shell/SectionRail.tsx` | `EDIT` | `+2 −0` | Renders `OnboardingBlock` above "Running now". |
| `apps/web-frontend-ui/src/shared/styles/shell.css` | `EDIT` | `~+60` | `.rail-onboarding` styles. No frame. |
| `apps/web-frontend-ui/src/features/mcp/index.ts` | `EDIT` | `~+1` | Exports `mcpSummaryOf` if it is not exported. |
| `apps/web-frontend-ui/project-architecture.md` | `EDIT` | `~+3` | Rule 9 names the new stored flag; the shell row names the onboarding files. |

## What the user sees

```text
BEFORE                         AFTER
┌ sidebar ─────────────┐       ┌ sidebar ─────────────────────┐
│ RUN                  │       │ RUN                          │
│ ⚗ Experiments        │       │ ⚗ Experiments                │
│ DATA ...             │       │ DATA ...                     │
│ CONFIGURE ...        │       │ CONFIGURE ...                │
│ AGENTS ...           │       │ AGENTS ...                   │
│                      │       │ ◎ GET STARTED   2 of 6    ✕  │
│                      │       │ ▬▬▬▬▬▬▬────────────────────  │
│                      │       │ ✓ Configure your AI providers│
│                      │       │ ✓ Connect your AI agent      │
│                      │       │ 3 Create a knowledge base  → │
│                      │       │ 4 Build an index             │
│                      │       │ 5 Create a test set          │
│                      │       │ 6 Run your first experiment  │
│ ● admin            ⋮ │       │ ● admin                    ⋮ │
└──────────────────────┘       └──────────────────────────────┘
no guide                       violet checks; the current step links on
```

Collapsed rail: one `Rocket` icon with the tooltip "Get started, 2 of 6". It links to the current step.

## Steps

### Unit 1 — `feat(web): compute the onboarding steps from live data`

- [ ] **1. Write the step model.** Add `onboardingStepsOf` with the done rules in the table below. Mark the first step that is not done as `current`.
    - *Done when* `pnpm test onboarding-steps` passes for each rule, for all-done, and for an empty install.
- [ ] **2. Write the hook.** Add `useOnboarding`. It reads role defaults, connections, MCP status, knowledge bases, ready index counts, test sets and experiments through their exported query options.
    - *Done when* the hook returns six steps and `doneCount` with no extra request for queries the shell already runs.

| Step | Label | Done when | Link |
|---|---|---|---|
| `providers` | Configure your AI providers | `sources.llm` and `sources.embedding` are `user` or `environment`, and both connections have `status.state === "ok"` | `/providers` |
| `agent` | Connect your AI agent | `mcpSummaryOf(status).knownHosts > 0` | `/mcp` |
| `knowledge-base` | Create a knowledge base | One knowledge base has `origin !== "built_in"` | `/knowledge-bases/new` |
| `index` | Build an index | One user knowledge base has a ready index | `/knowledge-bases/new-index?knowledgeBaseId=<first user KB without one>`, else `/knowledge-bases` |
| `testset` | Create a test set | One test set with `source !== "seed"` and `case_count > 0` covers a user knowledge base | `/testsets/new?knowledgeBaseId=<first ready user KB>` |
| `experiment` | Run your first experiment | One experiment has `status === "completed"` | `/experiments/new?knowledgeBaseId=&testsetId=` (prefilled when known) |

> [!WARNING]
> Do not count built-in knowledge bases or seeded test sets. A fresh install already has them, so every step would show done.

### Unit 2 — `feat(web): show the get started block in the sidebar`

- [ ] **3. Add the hide flag.** Copy the `rail-state.ts` pattern with the key `rag-arena.onboarding-hidden.v1` and `z.boolean()`.
    - *Done when* a hidden block stays hidden after a reload.
- [ ] **4. Draw the block.** Render a `section.rail-onboarding` with an `h2.rail-group-label` ("Get started", `Rocket` icon, "2 of 6" in mono), a `Meter`, an `ol` of steps and an `IconButton` (`X`, label "Hide get started").
    - *Done when* the block renders above "Running now" and each step link opens its screen.
- [ ] **5. Mount it in the rail.** Render the block when the steps are loaded, at least one step is not done, and the flag is false.
    - *Done when* the block disappears after the last step is done.
- [ ] **6. Update the architecture document.** Name the flag in rule 9. Add the onboarding files to the `app/shell` line of the folder structure.
    - *Done when* the document names every new file.

> [!DECISION]
> The block lives in `app/shell`, not in a feature. It reads seven features, and `project-architecture.md` names feature folders after backend routers. `useConsoleSignals` already sets this pattern.

## UI checks

| Check | Answer |
|---|---|
| Earned containers | The block has no frame. The step rows have no frame. The `Meter` track is a status signal. |
| Button ladder | The hide action is an `IconButton`. Each step is a rail link (a bespoke rail item, rule 17), with a number or a `Check` first and `ArrowRight` last on the current step. |
| Navigation levels | Each link opens a level 1 or level 2 screen. No drawer opens. |
| Predictability | Labels reuse section names ("knowledge base", "test set", "index"). Done is violet; no step uses coral. A failed connection shows on Models, not here. |

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/app/shell/onboarding-steps.ts` (new)

```ts
export type OnboardingStepId =
	| "providers" | "agent" | "knowledge-base" | "index" | "testset" | "experiment";

export type OnboardingStep = {
	id: OnboardingStepId;
	label: string;
	state: "done" | "current" | "upcoming";
	link: { to: string; search?: Record<string, string> };
};

export type OnboardingData = {
	roleDefaults: RoleDefaultsView;
	connections: ProviderConnectionView[];
	mcpStatus: McpStatus | undefined;
	knowledgeBases: KnowledgeBaseInfo[];
	readyIndexCounts: ReadonlyMap<string, number>;
	testsets: TestsetSummary[];
	experiments: ExperimentSummary[];
};

const USABLE_SOURCES = new Set(["user", "environment"]);

export function onboardingStepsOf(data: OnboardingData): OnboardingStep[] {
	const userKnowledgeBases = data.knowledgeBases.filter((kb) => kb.origin !== "built_in");
	const indexedKnowledgeBases = userKnowledgeBases.filter(
		(kb) => (data.readyIndexCounts.get(kb.id) ?? 0) > 0,
	);
	const doneById: Record<OnboardingStepId, boolean> = {
		providers: hasUsableRole(data, "llm") && hasUsableRole(data, "embedding"),
		agent: (data.mcpStatus?.clients.length ?? 0) > 0,
		"knowledge-base": userKnowledgeBases.length > 0,
		index: indexedKnowledgeBases.length > 0,
		testset: data.testsets.some((testset) => isUserTestset(testset, userKnowledgeBases)),
		experiment: data.experiments.some((e) => e.status === "completed"),
	};
	// The first step that is not done is current; the others keep their order.
	...
}
```

### `apps/web-frontend-ui/src/app/shell/SectionRail.tsx`

```diff
--- a/apps/web-frontend-ui/src/app/shell/SectionRail.tsx
+++ b/apps/web-frontend-ui/src/app/shell/SectionRail.tsx
@@ -188,2 +188,3 @@ export function SectionRail(...)
 			))}
+			<OnboardingBlock isExpanded={isExpanded} />
 			{running.length > 0 && (
```
