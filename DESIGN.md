# Ragson Console: Design Guide

> **Direction: Mission Control.** A dark operations console for people who build, run and compare RAG architectures. A left sidebar shows the live state of every section. A breadcrumb bar shows system health. Every screen opens with an icon header, then numbers, then the detail. Color is a signal, not decoration.

**Theme:** dark only. **Product:** an internal user console (`apps/web-frontend-ui`). There are no marketing pages. Do not use landing-page patterns: hero headlines, testimonial cards, logo strips, or display type larger than 32px.

The token values below are the ones in `apps/web-frontend-ui/src/shared/styles/tokens.css`. If this guide and that file disagree, the code is correct and this guide must be updated.

---

## 1. Principles

1. **State first.** The user must see what is running, what failed, and what needs attention from any screen. The sidebar status lines, the health LEDs in the top bar, and the status pills carry this information.
2. **Summary before detail.** A screen starts with an icon header, then a row of stat tiles, then panels and tables.
3. **Icons label everything.** Every section, page header, panel title, stat label, status pill and primary action has an icon. An icon never stands alone without a visible label or an accessible name.
4. **One primary action per screen.** The Live Wire pill is the main action of the screen. All other actions are neutral pills.
5. **Depth from tone, not shadow.** Surfaces stack from Void to Obsidian to Carbon to Graphite. Hairline insets separate them. There are no drop shadows, except for floating layers (popover, dialog, toast).
6. **Dense but calm.** Body text is 14px. Labels are 12-13px. Numbers and identifiers use the mono font. Large light display type is not used in the console.

---

## 2. Color

### Palette

| Name | Value | Token | Use in the console |
|---|---|---|---|
| Void Black | `#000000` | `--color-void-black` | Page canvas behind the workspace |
| Obsidian | `#0e0f11` | `--color-obsidian` | Sidebar, panels, stat tiles, cards |
| Carbon | `#141617` | `--color-carbon` | Inputs, wells, nested blocks inside a panel, icon tiles in rows |
| Graphite | `#1d2023` | `--color-graphite` | Neutral buttons, selected rows, current sidebar item, chips, meter tracks |
| Slate | `#21223a` | `--color-slate` | The one spotlight surface on a screen (for example the active pipeline stage) |
| Ash | `#303438` | `--color-ash` | Hairlines and dividers |
| Steel | `#3a3d40` | `--color-steel` | Stronger borders, hover on Graphite |
| Fog | `#61626b` | `--color-fog` | Disabled text and decoration only. Never for text that must be read |
| Smoke | `#8d8d96` | `--color-smoke` | Faintest readable text: eyebrows, captions, table headers, icon labels (4.9:1 on Graphite) |
| Cloud | `#a1a1aa` | `--color-cloud` | Secondary text, inactive navigation |
| Silver | `#cfcfd3` | `--color-silver` | Body text, data bars |
| Paper White | `#ffffff` | `--color-paper-white` | Titles, values, active navigation, running LED |
| Signal Violet | `#b6abff` | `--color-signal-violet` | Brand emphasis, healthy and completed LEDs, best score, focus ring, current-section marker, LLM calls |
| Live Wire | `#eef35f` | `--color-live-wire` | The filled primary action. Nothing else |
| Circuit Teal | `#00cbaa` | `--color-circuit-teal` | Diagrams and the scoring stage only. Never text or buttons |
| Signal Coral | `#ff8a7a` | `--color-signal-coral` | Errors, failures, destructive actions. Always with an icon or text |

### Roles

Components read role tokens only, never palette names:

| Role token | Maps to |
|---|---|
| `--surface-canvas` | Void Black |
| `--surface-card` | Obsidian |
| `--surface-nested` | Carbon |
| `--surface-raised` | Graphite |
| `--surface-raised-hover` | Steel |
| `--surface-spotlight` | Slate |
| `--text-strong` / `--text-body` / `--text-muted` / `--text-subtle` / `--text-disabled` | Paper White / Silver / Cloud / Smoke / Fog |
| `--border-hairline` / `--border-strong` | Ash / Steel |
| `--accent-brand` | Signal Violet |
| `--accent-action` | Live Wire |
| `--accent-diagram` | Circuit Teal |
| `--status-error` | Signal Coral |
| `--tint-brand` / `--tint-action` / `--tint-error` | 16% violet / 14% live wire / 14% coral backgrounds |

### Status signals

One mapping, used everywhere (sidebar LEDs, top bar LEDs, status pills, KPI accents):

| State | LED | Pill icon (lucide) | Color |
|---|---|---|---|
| Healthy, completed, connected | Filled dot with a soft ring | `Check` | Signal Violet |
| Running, building, syncing | Filled dot that pulses | `RefreshCw`, turning | Paper White |
| Failed, unreachable, key rejected | Filled dot | `CircleAlert` | Signal Coral on `--tint-error` |
| Queued, idle, not configured | Hollow ring | `Clock` | Smoke |

Live Wire is never a status color.

---

## 3. Typography

Inter is the documented substitute for TT Hoves. JetBrains Mono is the code face.

| Token | Size | Line height | Weight | Use |
|---|---|---|---|---|
| `--text-heading-sm` | 32px | 1.27 | 500 | Rare. Only a full-screen empty state |
| `--text-page-title` | 24px | 1.25 | 500, tracking -0.02em | The `h1` in the page header (`.display`) |
| `--text-subheading` | 20px | 1.29 | 500 | Drawer and dialog titles |
| `--text-body-md` | 16px | 1.7 | 400 | Long explanations, answers |
| `--text-body-sm` | 14px | 1.5 | 400 / 500 | Body, table cells, sidebar items, panel titles |
| `--text-label` | 13px | 1.4 | 500 | Buttons, field labels |
| `--text-label-sm` | 12px | 1.2 | 400 / 500 | Sidebar status lines, stat labels, captions, pills |
| `--text-caption` | 11px | 1.31 | 500, uppercase, tracking 0.023em | Eyebrows, group labels, table headers |
| `--text-stat` | 28px | 1.1 | 500, tabular, tracking -0.02em | The number in a stat tile |

Rules:
- Use weight 300 only at 48px and larger. The console does not use these sizes.
- Use mono (`--font-code`) for ids, step names, model names, file paths, counts in badges, latencies and scores.
- Use `font-variant-numeric: tabular-nums` wherever numbers line up.
- Do not set body text below 14px. Labels and metadata can be 11-13px.
- No em-dashes or en-dashes in any UI string.

---

## 4. Shape, space and elevation

| Element | Radius |
|---|---|
| Buttons, pills, badges, chips, segmented controls | 50px |
| Panels, stat tiles, cards, drawers | 12px |
| Inputs, wells, pickers, sidebar items | 8-10px |
| Icon tiles | 8px (28-30px tile) or 10px (40px tile) |

- Base unit: 4px. Use the `--spacing-*` scale only.
- Gaps: 12px between panels in a grid, 16-20px inside a panel, 2px between sidebar items, 14px between sidebar groups.
- Workspace padding: 24px on desktop, 16px on phones.

Elevation tokens:
- `--elevation-hairline`: inset 0.5px white at 10%. Buttons, inputs, chips, nested blocks.
- `--elevation-bevel`: top inset highlight. The primary button.
- `--elevation-card`: bevel plus hairline. Panels, stat tiles, cards.
- `--elevation-decorative`: stronger bevel and hairline. Floating popovers, the spotlight surface.
- `--elevation-selected`: 1px violet inset. Selected cards and the spotlight stage.

---

## 5. Iconography

- Library: `lucide-react` only, at stroke 1.5 (set globally on `.lucide`).
- Sizes: 18px in navigation, 20px in the page-header icon tile, 16px in buttons and panel titles, 14px in labels, stats and pills, 12px inside chips.
- Color: icons in labels use `--text-subtle`. The current section icon and healthy icons use `--accent-brand`. Error icons use `--status-error`.
- Each section has one icon and uses it everywhere (sidebar, breadcrumb, page header, command palette):

| Section | Icon |
|---|---|
| Experiments | `FlaskConical` |
| Runs | `History` |
| Knowledge bases | `Layers` |
| Datasets | `Database` |
| Architectures | `SlidersHorizontal` |
| Models | `Plug` |
| Storage | `Server` |

- Common label icons: `Target` (scores), `Clock` (time and latency), `Hash` (counts and tokens), `FileText` (documents, sources), `LayoutGrid` (chunks), `Cpu` (models), `Coins` (cost), `Activity` (status, live work), `CircleAlert` (failures).
- Icon-only buttons need an `aria-label` and a tooltip.
- Vendor marks (providers, stores) are the official SVGs in `public/logos/`, drawn with `BrandLogo`. A mono mark takes the current text color.

---

## 6. The console shell (Mission Control)

```
┌───────────────┬──────────────────────────────────────────────────────────┐
│ ◉ Ragson      │ ⚗ Run › Experiments          ◎ API ● ◎ Models 5/6 ● ⌘ │  top bar
│ [⌕ Search ⌘K] ├──────────────────────────────────────────────────────────┤
│ RUN           │ [⚗] Experiments                      (Compare) (+ New)   │  page header
│ ⚗ Experiments●│ ┌stat┐ ┌stat┐ ┌stat┐ ┌stat┐                              │  stat tiles
│   1 running   │ ┌panel──────────────────────┐ ┌panel──────────┐        │  panel grid
│ ⟲ Runs       ●│ │ ...                       │ │ ...           │        │
│ DATA ...      │ └───────────────────────────┘ └───────────────┘        │
│ RUNNING NOW   │                                                          │
│ ⚗ Agentic ▬▬  │                                                          │
│ ● Backend ok  │                                                          │
└───────────────┴──────────────────────────────────────────────────────────┘
```

### Sidebar (`app/shell/SectionRail`)
- Obsidian surface, 248px wide when expanded, 72px collapsed, a top row of icons below 768px.
- **Head:** the Ragson mark with the backend health LED, the name, and the health text.
- **Search:** a full-width search button that opens the command palette (`⌘K`).
- **Groups:** Run, Data, Configure, with 11px uppercase labels.
- **Item:** 18px icon, label, a 12px status line under the label, and an LED on the right. The status line is live data from that section (for example "1 running", "2 failed", "1 not indexed"). Hide the status line when there is no data. The current item has a Graphite fill, a hairline, a violet icon and a 3px violet marker on the left edge.
- **Running now:** a block that lists running experiments with a progress line. Hide it when nothing runs.
- **Foot:** backend status with its LED.
- Collapsed: icons only, with a tooltip that names the section and its status.

### Top bar (`app/shell/WorkspaceBar`)
- 64px (`--workspace-bar-height`), sticky, hairline bottom border.
- Left: the sidebar toggle, then a breadcrumb: section icon (violet), group name, chevron, section name.
- Right: health LEDs with labels (API, Models `ok/total`, Storage `ok/total`), then a command-palette icon button.

### Context column
A secondary column next to the sidebar is allowed only where a section needs persistent settings (Experiments: provider selection). It uses the Obsidian surface and the same panel rules.

---

## 7. Components

### Page header (`shared/ui/PageHeader`)
40px icon tile (Graphite, `--elevation-card`, violet icon), the `h1` at 24px, one line of subhead in Cloud, and the actions on the right. Actions are a neutral pill and at most one Live Wire pill. Every top-level screen and every create screen starts with it.

### Stat tile (`shared/ui/StatTile`)
Obsidian, 12px radius, `--elevation-card`, 18px padding. A 12px label with a 14px icon, a 28px value, and a 12px note under it. A failure count uses Coral for the value. Tiles sit in a row of 2-4 under the page header and show only real numbers from the API. Never invent a number.

### Panel
Obsidian, 12px radius, `--elevation-card`, 18-20px padding. The title is 14px medium with a 16px icon in Smoke. Actions in the title row are small pills or icon buttons. Panels sit on a 12-column grid with 12px gaps.

### Status pill (`shared/ui/StatusPill`)
22px high, 50px radius, Graphite fill, 12px medium text, a 13px icon from the status table. Failed pills use `--tint-error` and Coral text.

### LED
7px dot. Healthy: violet with a 3px ring at 18%. Running: white and pulsing. Failed: coral. Idle: a 1.5px Fog ring with no fill.

### Buttons (`shared/ui/Button`)
50px pill radius in every variant. Height 36px (30px small). Every button that starts work has a leading icon (`Plus`, `Play`, `Check`, `RefreshCw`, `Upload`, `Download`). Variants: `primary` (Live Wire, black text, bevel), default (Graphite, hairline), `quiet` (transparent, Graphite on hover), `link`, `text`. Destructive actions use the Coral tint and go through `ConfirmButton`.

### Tables (`shared/ui/Table`)
13px cells, 11px uppercase headers in Smoke, hairline rows, a light hover. The selected row has a Graphite fill. Scores show a 6px meter and a mono value. The best value in a column is violet. Tables with data-sized rows are capped and scroll (`table-scroll-capped`).

### Inputs and pickers
Carbon fill, 8px radius, hairline, a violet 1px inset on focus. Labels are 12-13px medium in Cloud. Model and store pickers show the vendor logo before the mono model name.

### Chips and tags
24px pills on Graphite with a 12px icon (architectures, roles). Tags are 20px on Carbon with a hairline. The brand tag (`default`, `Changed`) uses `--tint-brand` and violet text.

### Progress
4px track on Graphite, white fill, a caption with the step name, and a mono `done / total · %`. Long jobs also show in the sidebar "Running now" block.

### Errors and empty states
Errors are inline, near what failed, with `role="alert"`, a `CircleAlert` icon, a Coral title, and a Silver sentence that says how to fix it. An empty state says what will appear there and has the action that creates the first item.

### Diagrams
Pipeline stages are 8px-radius nodes on Carbon with a teal 1px inset, joined by 1.5px teal connectors. LLM stages use the violet tint. Scoring stages use the teal tint. Teal is for diagrams only.

---

## 8. Motion

- Feedback: 150ms color and background transitions.
- The sidebar width changes in 200ms, linear.
- Running LEDs pulse (1.6s). Running pill icons turn (1.6s linear).
- Respect `prefers-reduced-motion`: all animation stops.
- No entrance animations on page load.

---

## 9. Do and do not

### Do
- Open every screen with the page header, then real stat tiles, then panels.
- Show live state in the sidebar and top bar, from the API.
- Put an icon on every label that names a field, a metric or a section.
- Use one Live Wire button per screen, with a leading icon.
- Use mono text for ids, models, paths, numbers and step names.
- Separate surfaces with tone and hairlines.

### Do not
- Use hero headlines, display type above 32px, testimonial or logo-strip layouts, or marketing copy.
- Use drop shadows for depth, or gradients for decoration.
- Use Live Wire for anything other than the primary action.
- Use teal for text or buttons, or coral for anything that is not an error.
- Show an icon without a label or an accessible name.
- Invent numbers. A stat tile with no data shows a skeleton while loading and is hidden when the API has no value.
- Put body text below 14px, or use em-dashes in UI copy.

---

## 10. Agent quick reference

- Surfaces: `#000000` canvas, `#0e0f11` panel and sidebar, `#141617` nested, `#1d2023` raised.
- Text: `#ffffff` strong, `#cfcfd3` body, `#a1a1aa` muted, `#8d8d96` subtle.
- Border: `#303438` hairline, `#3a3d40` strong.
- Signals: `#b6abff` healthy and brand, `#ffffff` running, `#ff8a7a` failed, `#61626b` ring for idle.
- Primary action: `#eef35f` pill with black text, one per screen.
- Diagrams: `#00cbaa`.
- Radii: 50px pills, 12px panels, 8px inputs.
- Fonts: Inter 400/500, JetBrains Mono for data.
