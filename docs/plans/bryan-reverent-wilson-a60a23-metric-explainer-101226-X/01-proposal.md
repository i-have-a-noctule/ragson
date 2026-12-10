# Explain every evaluation metric

> "Ninety-four percent nDCG. Nobody in the room knows if that is good, but everybody nods."
> - El Barto

## Overview

**Request**: Add an explanation of how each evaluation metric works, similar to the architecture explainer and the query enrichment explainer. Use diagrams and animation where they help. The product must also teach, not only compare.

**Created**: 10 December 2026

## What

- A wide **Metric explainer** drawer (level 3) on the experiment result screen. It opens from the Scoreboard headers, the Categories metric picker, a "How metrics work" text button and a "How we pick a winner" text button.
- A **Metrics** tab on the Architectures screen (level 1). It lists every metric beside the explainer of the selected metric, so a user can learn without an experiment.
- Animated scenes for the core metrics: the four judge criteria, Hit@k, Precision@k, Source recall, MRR, nDCG, ROUGE-L and the winner pick.
- Text, a formula line and a worked example for every other metric.

## Why

The Scoreboard shows about 25 metrics. Today each metric has one short sentence in a native `title` tooltip. Most users do not know what precision, recall, F1, MRR or nDCG mean. Without that knowledge, the comparison is a table of numbers that the user cannot trust or read.

## Impact

- Frontend only. No server or API change.
- The animation engine of the architecture explainer moves from `features/strategies` to `shared`, because a second feature now uses it (rule 1).
- `features/experiments` gets the metric copy, the sample data, the scenes and the drawer.
- The Architectures screen gets a Metrics tab through a slot, because `strategies` cannot import `experiments` (rule 4).

## Flow

```mermaid
flowchart LR
  subgraph shared
    E[Explainer engine<br/>player · timeline · drawing]
  end
  subgraph experiments
    C[METRIC_EXPLAINERS<br/>copy + sample] --> S[Metric scenes]
    S --> E
    C --> D[MetricExplainer]
    D --> DR[Metric explainer drawer<br/>?explain=]
    D --> L[MetricLibrary]
  end
  subgraph strategies
    P[StrategiesPage<br/>?tab=metrics&metric=]
  end
  R[routes/strategies.tsx] -- slot --> P
  L -. passed as slot .-> R
  DR --> V[Scoreboard · Categories · Verdict · Head to head]
```

## Watch out

> [!WARNING]
> Keep one name per metric. Read every label from `METRIC_DISPLAYS` and `SCOREBOARD_GROUPS`, never from new strings (DESIGN.md section 8, rule 1).

> [!WARNING]
> Never open the drawer from the Compare answers drawer. A drawer never opens another drawer (rule 20).

> [!WARNING]
> Compute every sample number with the same formula as the backend. A wrong number in a teaching screen is worse than no number.
