# Ragson Console: Design Guide

> **Direction: Mission Control.** A dark operations console for people who build, run and compare RAG architectures. A left sidebar shows the live state of every section. A breadcrumb bar shows system health. Every screen opens with an icon header, then numbers, then the detail. Color is a signal, not decoration.

**Theme:** dark only. **Product:** an internal user console (`apps/console`). There are no marketing pages. Do not use landing-page patterns: hero headlines, testimonial cards, logo strips, or display type larger than 32px.

The token values below are the ones in `apps/console/src/shared/styles/tokens.css`. If this guide and that file disagree, the code is correct and this guide must be updated.

---

## 1. Principles

1. **State first.** The user must see what is running, what failed, and what needs attention from any screen. The sidebar status lines, the health LEDs in the top bar, and the status pills carry this information.
2. **Summary before detail.** A screen starts with an icon header, then a figure strip of real totals, then panels and tables.
3. **Icons label everything.** Every section, page header, panel title, stat label, status pill and primary action has an icon. An icon never stands alone without a visible label or an accessible name.
4. **Rank every action by weight.** One Live Wire button per screen is the main action. Every other action takes the lightest rung of the button weight ladder (section 7, Buttons) that still reads, so the eye finds what matters before it reads a label.
5. **Depth from tone, not shadow.** Surfaces stack from Void to Obsidian to Carbon to Graphite. Hairline insets separate them. There are no drop shadows, except for floating layers (popover, dialog, toast).
6. **Dense but calm.** Body text is 14px. Labels are 12-13px. Numbers and identifiers use the mono font. Large light display type is not used in the console.
7. **A frame has to earn its place.** A box (a fill with radius, a stroke, or both) is a role, not a layout tool. Group content with headings, space and hairlines first. Only the four roles in section 4 ("Earned containers") get a frame, and a frame never sits inside another frame, except a control or the current selection.
8. **Three levels of navigation, never more.** The sidebar opens a section (level 1). A child screen in the same section opens in place, with a Back arrow (level 2). A drawer or dialog does one short task on top of a screen (level 3). A drawer never opens another drawer or dialog, and the primary action of a section never opens one: it goes to its own screen. Section 6, "Navigation levels", has the rules.
9. **Predictable before clever.** The same thing has one name, one format and one place on every screen, so the user never has to learn a screen twice. Section 8, "Predictability", lists the rules that keep the console obvious.

---

## 2. Color

### Palette

| Name | Value | Token | Use in the console |
|---|---|---|---|
| Void Black | `#000000` | `--color-void-black` | Page canvas behind the workspace |
| Obsidian | `#0e0f11` | `--color-obsidian` | Sidebar, dashboard panels, diagram canvases, drawers |
| Carbon | `#141617` | `--color-carbon` | Inputs, pickers, row hover, rows on a diagram canvas |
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
| Live Wire | `#eef35f` | `--color-live-wire` | The filled primary action, and the answer inside an animated explainer. Nothing else |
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

| State | LED | Pill icon | Color |
|---|---|---|---|
| Healthy, completed, connected | Filled dot with a soft ring | `CheckIcon` | Signal Violet |
| Running, building, syncing | Filled dot that pulses | `RefreshIcon`, turning | Paper White |
| Failed, unreachable, key rejected | Filled dot | `AlertIcon` | Signal Coral on `--tint-error` |
| Queued, idle, not configured | Hollow ring | `ClockIcon` | Smoke |
| Cancelled by the user | Hollow ring | `MinusIcon` | Smoke. Never Coral, because nothing failed |

Live Wire is never a status color.

---

## 3. Typography

Inter is the documented substitute for TT Hoves. JetBrains Mono is the code face. Poppins SemiBold is only the face of the `ragson` wordmark, and the brand files draw it as outlines (section 5, "Brand"), so the console never loads Poppins.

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
| `--text-stat` | 28px | 1.1 | 500, tabular, tracking -0.02em | A large standalone number (the figure strip uses 20px mono) |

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
| Dashboard panels, diagram canvases, drawers | 12px (`--radius-cards`) |
| Buttons, icon buttons, segmented controls, inputs, pickers, selected rows, sidebar items | 8px (`--radius-buttons`, `--radius-inputs`) |
| Status pills, badges, chips, tags, keys | 6px (`--radius-badges`) |
| Dots, LEDs, bars, tracks, number circles | Fully round (`--radius-round`) |
| Icon tiles | 8px (28-30px tile) or 10px (40px tile) |

- Base unit: 4px. Use the `--spacing-*` scale only.
- Gaps: 12px between panels in a grid, 16-20px inside a panel, 2px between sidebar items, 14px between sidebar groups.
- Sections: 24px of space above and below, one hairline between two sections that follow each other.
- Workspace padding: 40px on top on every screen size (it holds the back link of a level 2 screen), 40px on the sides on desktop, 16px on phones.

### Earned containers

A frame is a fill with a radius, a stroke, or both. An element gets a frame only when it has one of these four roles:

1. **Floating layer:** drawer, dialog, popover, menu, toast.
2. **Control or status signal:** button, input, picker, chip, tag, status pill, segmented control, inline alert, a control inside a tunable setting row (`SettingRow`).
3. **The current selection:** the one selected row or option in a list. A fill, no stroke.
4. **Data canvas:** a diagram, a chart, a code block, a table scroller, a dashboard instrument panel.

Everything else has no frame: page sections, groups of fields, facts, list items, explanations, empty states, the vendor logo next to a name. It sits on its parent surface and is grouped by a heading (14px medium with a 16px icon), 20-24px of space, and at most one hairline between two groups.

Nesting: a frame never holds another frame, except a control or the current selection. A data canvas holds rows and marks, not boxes: the items in a diagram list are rows on one tone, with no stroke.

Self-check before a UI change is done: name the role of every frame you added. If it has none, remove the frame.

### A state never moves the layout

A hover, a focus, a selection or a changed value keeps the size and the place of every element. Draw the state with a fill, a colour, an inset `box-shadow` or an `outline`, never with a border, padding, margin, size or font weight. Something that shows only in one state (Restore, the selection bar) keeps its place while it is hidden. A ring shows all four sides: give a scrolling or clipping box inner padding for it, or set `outline-offset: -2px`. A section that opens on purpose, such as a contender row, may still push content down. `make check` runs `pnpm --filter console check:layout`, which finds a style that breaks this rule.

Elevation tokens:
- `--elevation-hairline`: inset 0.5px white at 10%. Buttons, inputs, pickers, chips. Never a static block.
- `--elevation-bevel`: top inset highlight. The primary button.
- `--elevation-card`: bevel plus hairline. Dashboard panels (data canvases).
- `--elevation-decorative`: stronger bevel and hairline. Floating layers.
- `--elevation-selected`: 1px violet inset. A selected option card in a picker (a control). A selected row uses the Graphite fill instead.

---

## 5. Iconography

- Library: the Ragson icons in `shared/ui/icons` (`@/shared/ui/icons`), drawn from the bowler: a 1.5px line, the brim and the crown, and one signal part. **`ICONS.md` holds their rules, the full set and how to draw a new one; read it before you add or draw an icon.** Every icon comes from that one module: an icon that is not drawn yet is a `lucide-react` icon (stroke 1.5, set globally on `.lucide`) re-exported there, and no screen imports `lucide-react` itself.
- Signal: the one signal part of a Ragson icon turns Signal Violet (Coral on a failure icon) at 20px and larger, such as the page-header tile. Smaller icons are one colour.
- Sizes: 18px in navigation, 20px in the page-header icon tile, 16px in buttons and panel titles, 14px in labels, stats and pills, 12px inside chips.
- Color: icons in labels use `--text-subtle`. The current section icon and healthy icons use `--accent-brand`. Error icons use `--status-error`.
- Each section has one icon and uses it everywhere (sidebar, breadcrumb, page header, command palette):

| Section | Icon |
|---|---|
| Experiments | `FlaskIcon` |
| Knowledge bases | `LayersIcon` |
| Testsets | `DatabaseIcon` |
| Architectures | `SlidersIcon` |
| Models | `PlugIcon` |
| Storage | `ServerIcon` |
| Evals | `ScaleIcon` |
| MCP | `AgentIcon`. The sidebar item shows the logo of the agent with the latest call when that agent has one (`CodingAgentMark`) |

- Common label icons: `GaugeIcon` (scores), `ClockIcon` (time and latency), `HashIcon` (counts and tokens), `DocumentIcon` (documents, sources), `LayoutGrid` (chunks), `Cpu` (models), `CoinsIcon` (cost), `Activity` (status, live work), `AlertIcon` (failures).
- Icon-only buttons need an `aria-label` and a tooltip.
- Vendor marks (providers, stores) are the official SVGs in `public/logos/`, drawn with `BrandLogo`. A mono mark takes the current text color.

### Brand

The Ragson brand files live in `apps/console/public/brand/`, and the app loads them at `/brand/...`. Its `README.md` lists every file and its use. Take a logo, an icon or a loader from that folder; never redraw the hat or set the name in live text as a logo.

- **The logo** is one Signal Violet bowler and the word `ragson` in Poppins SemiBold. The brim stands on the baseline, the hat is two x-heights tall, and the gap is half an x-height.
- **Versions:** horizontal (the full-width logo), stacked, square, the mark (the hat alone), the wordmark, app icons, the favicon and the social card. On a light ground use the `on-light` files (Deep Violet `#4b3fb0` and Obsidian).
- **Two hats appear only in motion:** the loaders in `brand/motion/` move two clean solid hats, violet for contender A and white for contender B. A static logo never shows two hats.
- **Where the console shows it:** the sidebar head (the mark in the health slot and the white wordmark), the gate screens (the horizontal logo), the HTML head (favicon, touch icon, manifest, Open Graph card), and every loading state, through the loaders (section 7, "Loading").

---

## 6. The console shell (Mission Control)

```
┌───────────────┬──────────────────────────────────────────────────────────┐
│ ◉ Ragson      │ ⚗ Run › Experiments          ◎ API ● ◎ Models 5/6 ● ⌘ │  top bar
│ [⌕ Search ⌘K] ├──────────────────────────────────────────────────────────┤
│ RUN           │ [⚗] Experiments                      (Compare) (+ New)   │  page header
│ ⚗ Experiments●│ Total 6 │ Cases 90 │ Done 3                                │  figure strip
│   1 running   │ ┌panel──────────────────────┐ ┌panel──────────┐        │  panel grid
│               │ │ ...                       │ │ ...           │        │
│ DATA ...      │ └───────────────────────────┘ └───────────────┘        │
│ RUNNING NOW   │                                                          │
│ ⚗ Just grep ▬ │                                                          │
│ ● Backend ok  │                                                          │
└───────────────┴──────────────────────────────────────────────────────────┘
```

### Sidebar (`app/shell/SectionRail`)
- Obsidian surface, 248px wide when expanded, 72px collapsed, a top row of icons below 768px.
- **Head:** the Ragson mark (`/brand/logo/ragson-mark.svg`) with the backend health LED, the white wordmark at 14px, and the health text.
- **Search:** a full-width search button that opens the command palette (`⌘K`).
- **Groups:** Run, Data, Configure, Agents, with 11px uppercase labels.
- **Item:** 18px icon, label, a 12px status line under the label, and an LED on the right. The status line is live data from that section (for example "1 running", "2 failed", "1 not indexed"). Hide the status line when there is no data. The current item has a Graphite fill, a hairline, a violet icon and a 3px violet marker on the left edge.
- **Running now:** a block that lists running experiments and the test sets being generated, each with its section icon and a progress line, linked to its page. Hide it when nothing runs.
- **Foot:** the account row, pinned to the bottom of the sidebar: a round avatar with the initial of the admin, the username in mono, and a `EllipsisVertical` mark. Collapsed, only the avatar shows, with an Account tooltip. The row opens a popover that names the admin and holds two `text` actions: Change password (`KeyRound`, `ArrowRightIcon`) and, under a hairline, Sign out (`LogOut`, `tone="danger"`). Sign out ends every session of the admin, so it is Coral; it needs no confirm, because no data is lost.
- Collapsed: icons only, with a tooltip that names the section and its status.

### Top bar (`app/shell/WorkspaceBar`)
- 64px (`--workspace-bar-height`), sticky, hairline bottom border.
- Left: the sidebar toggle, then a breadcrumb: section icon (violet), group name, chevron, section name.
- Right: health LEDs with labels (API, Models `ok/total`, Storage `ok/total`, MCP with its count of active agents), then a command-palette icon button.

### No context column
Nothing sits between the sidebar and the workspace. Settings that a screen needs live on that screen (the models of an experiment sit under the stage of each contender), and the shared defaults live on Models.

### Navigation levels

The console has three levels of navigation. Every screen, drawer and dialog belongs to exactly one of them.

| Level | What it is | How the user opens it | How the user goes back |
|---|---|---|---|
| 1. Section | The one main screen of a sidebar item: Experiments, Knowledge bases, Testsets, Architectures, Models, Storage, Evals, MCP | The sidebar, the command palette, or its shortcut | Not applicable: it is the top |
| 2. Child screen | A screen inside the same section: a detail, an editor, a create flow or a chooser with its own actions. It has its own route under the section path (`/testsets/$testsetId`, `/providers/connections/$connectionId`) | A link or a row action on a level 1 or level 2 screen | The `BackLink` (`ArrowLeft` and the name of the screen it returns to) above its `PageHeader` |
| 3. Overlay | A `SideDrawer` or a dialog for one short task: a form, a confirm step, a picker, an explainer, a preview, a file browser | A button on a level 1 or level 2 screen | Close, Escape, Cancel or the backdrop. It closes back to the screen under it |

Rules:

1. **Level 1 is the sidebar.** Only the eight sections are level 1. Tabs, filters and the selected item of a list on a section screen stay on level 1, in its search params.
2. **Level 2 opens in place, never in a drawer or a dialog.** It replaces the section screen in the workspace. The sidebar item and the breadcrumb of its section stay current, because its route starts with the section path.
3. **Every level 2 screen has a Back arrow, and nothing moves.** `shared/ui/BackLink` sits above the `PageHeader`, as a compact 24px `quiet` link with the `ArrowLeft` icon. It is out of the page flow, in the workspace's top padding, so the icon tile and the title of a level 2 screen are at the same position as on its section screen. Do not put anything else above the `PageHeader` (no eyebrow that repeats the section name, no wrapper padding), and keep the title top-aligned with the icon tile. Back goes to the screen that opened it: the section screen, or the level 2 screen that linked to it (the link sends that origin in a search param). Back keeps the tab and the filters of the screen it returns to.
4. **Level 3 opens only from a level 1 or level 2 screen.** A drawer or a dialog never opens another drawer or dialog, and a drawer has no Back button. When a task in a drawer needs a next step with its own overlay, that content is a level 2 screen instead: the drawer closes and the app goes to the level 2 screen, or the content moves to one.
5. **Choose the level by the work, not by the size.** Use a level 2 screen when the content has its own tabs, more than one action that opens something, a list that grows with the data, or more than one step. Use a level 3 overlay when the user does one task and closes it: fill one form, confirm one change, pick one value, read one explainer or preview.
6. **Parts of a control are not a level.** Popovers, menus, select lists, comboboxes and tooltips belong to the control that opens them, so they can open inside a drawer.
7. **The command palette is the one exception.** `⌘K` can open from any level, because it only goes to a level 1 section and closes on the way.
8. **A link to another section moves the sidebar.** Use one only when the target belongs to that section (open Models to fix a key). It opens the target section screen or its level 2 screen, never its drawer.
9. **The primary action of a section opens a whole screen.** The Live Wire button on a level 1 screen (New experiment, New knowledge base, New testset, Add connection) goes to a level 2 screen with a Back arrow, never to a drawer or a dialog. Knowledge bases is the model: New knowledge base opens `/knowledge-bases/new`. Every other way to the same task (an empty state, an Add button on a row group, a Connect link on a provider card) goes to the same screen, with the fields it already knows filled in. Creating and editing a record share that screen (`/new` and `/$id/edit`), so one form has one shape.
10. **The primary action of a level 2 screen does its task in place.** It saves, starts or continues (Save default, Generate testset, Add connection). It never opens a drawer or a dialog. A level 3 drawer or dialog has its own primary action in its footer, and that action closes it.
11. **A new view or step starts at the top.** A route does this by itself, and the browser Back button returns to the earlier place. A step that replaces the content without a route uses `useViewStart` (`shared/hooks/useViewStart.ts`). A tab, a filter or a drawer never moves the page.

Current map:

| Section | Level 2 screens | Level 3 overlays |
|---|---|---|
| Experiments | New experiment (primary), experiment detail (tabs: Overview, Scoreboard, Head to head, Latency, Categories, Questions, Setup, Details), the comparison of two experiments, the audit of one answer (Audit on a Questions row or on an answer of the Compare answers drawer) | The cases of one pairing (from a Head to head cell), the answers to one question (Compare on a row of the Questions tab or of the report card, Read the full answers on a running experiment), the query enrichment techniques (from an info button in the Query column of New experiment, or its Contenders heading), how a metric works (an info button on a Scoreboard header, the Categories metric or the Head to head heading, or How metrics work and How we pick a winner), Re-score (the scoring switches, the evaluators and the call count, from the header), the answer approaches (Edit approaches on a contender of New experiment: list, create, edit and delete in one drawer, because a navigation would lose the unsaved draft) |
| Knowledge bases | New knowledge base (primary: Source, Organise, Review and publish, ending on a done state whose Create index opens the index builder), build an index (a Build index action on each ready row, Continue setup on a row without an index, Create index after Publish, or the Indexes tab of the details), knowledge base details (tabs: Indexes, Files, Details), the entity graph of one index (Add, Continue, Update or Open in the Entity graph column of the Indexes tab), install an official benchmark (Install on the row of a benchmark that is not installed, in the Knowledge bases or the Test sets table) | Default index chooser, file handling explainer, chunk strategy explainer and Context for search explainer (See how it works on an option card) |
| Testsets | New testset (primary), generate a testset, testset editor (tabs: Cases, How it was made, Experiments, Details) | None (a testset keeps the knowledge base it was written for) |
| Architectures | None (the selected architecture is a level 1 selection) | None |
| Models | Add connection (primary: a guided setup of Provider, Connect, optional Default models and Done; Connect is a sign-in at OpenAI for a ChatGPT subscription), edit a connection, role default, connection details | Local model download confirm |
| Storage | Add connection (primary), edit a connection, store chooser, connection details | Database switch confirm |
| Evals | New metric (primary) and edit a metric (one guided form: Prompt, Pass or fail, Test, Name), metric details (its animated diagram, then its evaluation prompt or a scored sample) | The answer picker of a test (Pick an answer in the Test step), how a metric works (Full explanation on a metric) |
| MCP | None (the selected host is a level 1 selection, in `?host=`; the screen has no primary action because it creates nothing) | None |
| Account (sidebar foot, not a section) | Change password | None (the account menu is a popover, part of its control) |

Self-check before a UI change is done: name the level of every screen, drawer and dialog you added or changed. If a drawer or a dialog opens from another drawer, move one of them to a level 2 screen.

### Gate screens (`/setup`, `/sign-in`, `/welcome`)

The two screens before sign-in, and the welcome screen that follows the setup, are outside the three levels: no sidebar, no top bar, no `BackLink`. They use the Bowler layout:

- The left half is the bowler image (`public/sign-in-bowler.jpg`), cropped to fill its half. On a phone it becomes a band above the form.
- The right half is the form on the Void canvas, in one column of at most 380px: the horizontal Ragson logo (`/brand/logo/ragson-logo-horizontal-on-dark.svg`, 32px high) with the backend status LED, the 24px title and one line of subhead, the inline alert, the fields and one full-width `primary` button.
- Only the setup link opens the form of `/setup`, because it carries the token: the form asks only for a username and a password. Without the link, or after the server rejects an old one, `/setup` shows no field and no button. It shows three numbered steps: where the terminal shows the link, the command that shows it again (a code block with Copy), and what follows.
- Nothing is framed except the controls and the alert. The password field has a Show password `IconButton` inside it.
- The welcome screen connects a coding agent. Its column is at most 480px, and the mark of the chosen agent sits on the plinth of the photo. The photo is dim while Ragson waits and comes on with the first call of the agent: the light is the state change, so nothing else on the screen moves. It always offers Skip for now.

---

## 7. Components

### Page header (`shared/ui/PageHeader`)
40px icon tile (Graphite, `--elevation-card`; a Ragson icon in Silver with its violet signal part, a lucide icon in violet), the `h1` at 24px, one line of subhead in Cloud, and the actions on the right. Actions are a neutral button and at most one Live Wire button. Every level 1 and level 2 screen starts with it. On a level 2 screen the `BackLink` sits above it.

### Figure strip (`shared/ui/StatTile`: `StatTiles` holding `StatTile`s)
The totals under the page header, with no frame, so the table below stays the strongest object on the screen. Each figure is a 12px label with a 14px icon, a 20px mono value, and an optional 12px note under it. Figures sit in one row on the canvas, 28px apart, split by a 1px hairline; the first has no hairline. A failure count uses Coral for the value, a completed count may use violet. Show 2-4 figures, only real numbers from the API. Never invent a number. While loading, the strip shows an inline brand loader.

### Panel
A data canvas (role 4 in "Earned containers"): dashboard instruments and stat groups. Obsidian, 12px radius, `--elevation-card`, 18-20px padding. The title is 14px medium with a 16px icon in Smoke. Actions in the title row are small buttons or icon buttons. Panels sit on a 12-column grid with 12px gaps. A panel holds rows, charts, tables and controls, never another panel, card or well.

### Section (`shared/ui/Section`)
The unframed group for configure and detail screens (Architectures, Models, Storage, drawers). A heading row (14px medium Paper title, 16px icon, optional meta or actions on the right), then the content on the parent surface. Two sections that follow each other are split by one hairline and 24px of space. A section never gets a fill or a stroke.

### Tabs
Tabs that switch the whole body of a screen (Models: Default models, Connections and Model settings; Architectures: Settings, How it works and Tools of the model) are underline tabs: a hairline under the row, a 2px violet line under the current tab. The segmented control is for a view switch inside one component. A tab count is a 6px-radius mono badge on Graphite; on the current tab it turns violet on `--tint-brand`. The focus ring sits inside the tab (`outline-offset: -2px`), because the tab row scrolls and clips anything outside it. To narrow one list of records by a value, use filter selects in the data table toolbar, never tabs. A list whose records have a state shows it the same way everywhere: a Status column with a `StatusPill` and a status filter (Knowledge bases by status; Testsets by status, knowledge base and source; Experiments by knowledge base).

### Status pill (`shared/ui/StatusPill`)
22px high, 6px radius, Graphite fill, 12px medium text, a 13px icon from the status table. Failed pills use `--tint-error` and Coral text.

### LED
7px dot. Healthy: violet with a 3px ring at 18%. Running: white and pulsing. Failed: coral. Idle: a 1.5px Fog ring with no fill.

### Buttons and the weight ladder (`shared/ui/Button`, `shared/ui/IconButton`, `shared/ui/ConfirmButton`)
Keep the actions; rank them by weight. Every action takes the lightest rung that still reads. `variant` is required on `Button`, so every button states its rung.

| Rung | Variant | Look | Use it for | Limit |
|---|---|---|---|---|
| 1 | `primary` | Live Wire button, black text, bevel | The main action of the screen, or of a drawer or dialog footer. On a section screen it goes to its own level 2 screen, never to a drawer or dialog | One per screen (one per footer) |
| 2 | `secondary` | Graphite button with a hairline | The main action of one region: a banner, an empty state, an inspector header, a lane | One per region |
| 3 | `quiet` | No fill until hover (then Graphite) | Cancel, Back, Close, Try again, Refresh, and supporting actions next to a primary or secondary | No limit, never alone as the main action |
| 4 | `text` | Violet text, underline on hover, always with an icon | The usual action on a row, card or table row (View, Manage, Change, Make default), or an action inside a sentence | One per item |
| 5 | `icon` (`IconButton`) | 36px square icon button, tooltip and `aria-label` | Routine actions repeated on items (Test, Details, Edit, Delete, Remove) | Any, always with a tooltip |

- A row, card or table row never holds a `primary` or `secondary` button. Items use `text` and `icon` only. The one exception is Copy prompt inside the chosen coding agent card (`CodingAgentOption`): it is the `primary` action of the screen while that card is chosen, or `secondary` when the step bar keeps its own primary action.
- Danger: `tone="danger"` turns any rung Coral. Destructive actions always go through `ConfirmButton`. On an item it rests as a trash icon (`icon={TrashIcon}`) and opens into its Coral confirm label on the first click; in a header it is a `quiet` danger button.
- Every button that starts work has a leading icon (`PlusIcon`, `PlayIcon`, `CheckIcon`, `RefreshIcon`, `Upload`, `Download`).
- **A text link that does something always shows an icon**, so it reads as an action and not as plain text. This covers `text` buttons and links inside sentences:
    - An action puts the icon of its verb first: `PlayIcon` Run experiment, `Pencil` Edit, `CheckIcon` Make default, `RotateCcw` Restore, `X` Clear, `Download`, `SparklesIcon` Generate.
    - A link that goes to another screen ends with `ArrowRightIcon` (Manage, Open Models, Continue setup).
    - A link to another site ends with `ExternalLink`.
    - Use 14px in buttons and 12px inside a sentence.
- The name of a table row that opens its screen ends with a `ChevronRight` (`DataTableRowLink`). Buttons have an 8px radius; `primary` is 44px high, `secondary` and `quiet` 40px, `icon` 36px.
- Order inside a group: the heavier action last (on the right), the usual `text` action before the icons.
- Self-check before a UI change is done: name the rung of every button you added and check the limits above. Two buttons with the same weight in one region means one of them is the wrong rung.

### Data table (`shared/ui/DataTable`): the official table
Every list of records people open or act on (testsets, knowledge bases, experiments, runs, connections, indexes, stores) is a `DataTable`. It is the "Bulk selection" pattern, and nothing else draws a list of records:

- **One data canvas.** Obsidian, 12px radius, `--elevation-card`. Nothing inside it gets a second frame, and on a dashboard grid it spans all 12 columns instead of sitting in a `Panel`.
- **Toolbar.** The top band holds a one-line hint (or a search and filters) on the left and the real count on the right ("6 testsets").
- **Selection bar.** When rows are selected, the toolbar turns Graphite and shows "N selected", a quiet Clear and the bulk actions. Heavier actions go last, the region action is `secondary`, and a delete is a quiet danger `ConfirmButton` with a `TrashIcon` label icon.
- **Checkboxes only where a real bulk action exists.** Examples: delete, test, or compare two. A row that cannot take the action (built in, active, default) shows a disabled box with a tooltip that says why. Shift-click selects a range. The header box selects every selectable row and shows a dash when only some are selected.
- **Real column headers.** 11px uppercase Smoke labels, each with its 13px icon, sticky while the body scrolls. Every column that holds data people compare sorts. The sorted column shows a violet arrow and sets `aria-sort`. Names sort ascending first; counts and dates descending first.
- **Grouped rows.** A table whose order carries meaning (the metrics of Evals, by pipeline step) opens each group with a Graphite band: a violet 18px icon, its name at 16px, one quiet question and its count. The band stays under the column headers until the next group comes, and the toolbar holds a menu of the groups that marks the one on screen and scrolls to another (`groupOf`, `groupInfo`). A grouped table does not sort and has no filter by group.
- **Rows.**
    - Cells are 13px with hairlines between rows.
    - The hover is Carbon, and a selected row is Graphite.
    - Numbers and dates are right-aligned in mono.
    - The first column names the row. When the row opens a level 2 screen, the name is a `DataTableRowLink`: strong text with a trailing chevron.
    - A picker in a cell (a control) may open a level 3 drawer.
- **Row actions.** The last column holds only `text` buttons and `IconButton`s, with a delete as an icon `ConfirmButton`. Never a `primary` or `secondary` button on a row. The actions column sticks to the right edge, so the actions stay on screen when the table scrolls sideways; a hairline marks its left edge while more columns sit under it. When rows have different actions, give the column a visible name (`actionsHeader`) and give every row an action: an empty cell reads as a fault.
- **Keep the actions in view.** One column (usually the name) is the `fill` column: it takes the width the others leave and cuts long text with an ellipsis, so the table fits without a side scroll. Put secondary facts of a row on the quiet line under its name (a testset's source, then its description) instead of in their own columns, keep count columns narrow, and show dates without the time (the full time is the tooltip).
- **States inside the canvas.**
    - Loading shows one row with the brand loader.
    - An error shows the inline alert with Try again.
    - An empty list shows the `EmptyState`, with the action that fills it.
- **Height.** The body caps at 560px and scrolls in place.
- **Bulk deletes use one request.** Each record has a `POST /<records>/batch-delete` endpoint that returns `{ deleted, failures }`. The table names every item that stayed, with its reason.

Comparison and visualization tables (scorecards, funnels, matrices, the editable case grid) are not lists of records. They keep `shared/ui/Table`: 13px cells, 11px uppercase headers in Smoke, hairline rows, a light hover. Scores show a 6px meter and a mono value, the best value in a column is violet, and data-sized tables are capped (`table-scroll-capped`).

### Tunable settings (`shared/ui/SettingRow`)
A setting with a default is one unframed row, never a card: the label, its hint and "Why this default" on the left; the control, its bounds and Restore on the right. Rows stack in `.setting-rows` with one hairline between them, never in a grid of tiles. Pick the control by the kind of value, and use no other:

| Value | Control |
|---|---|
| Whole number (attempts, chunk size, `top_k`) | `NumberSetting` with a whole step: minus, a 72px field with a visible edge, plus |
| Decimal (temperature, minimum score) | `NumberSetting` with a decimal step: a 120px slider beside the field |
| On or off | `BooleanSetting`: a switch with a track and its On or Off word |
| One of a fixed list | `ChoiceSetting`: a `Select` |
| A recommended band (architecture parameters) | The same control, with the 4px band meter under it (`band`) |
| Several settings in one dense row (a contender pipeline) | `CompactSetting`, never `SettingRow` |

A changed value turns its control violet and shows Restore. The options that were compared before this rule, with the reasons, are in the [Setting card: 12 replacement options](https://claude.ai/artifact/7Ccn185EcHekY9SawfND68) canvas.

### Inputs and pickers
Carbon fill, 8px radius, hairline, a violet 1px inset on focus. Labels are 12-13px medium in Cloud. Model and store pickers show the vendor logo before the mono model name. A select whose options are hard to tell apart by name may play the scene of its highlighted option beside the list (`SearchModeSelect`).

### Chips and tags
24px chips on Graphite with a 12px icon (architectures, roles). Tags are 20px on Carbon with a hairline. The brand tag (`default`, `Changed`) uses `--tint-brand` and violet text.

### Progress
The brand loader of the job above a 4px track on Graphite, white fill, a caption with the step name, and a mono `done / total · %`. Long jobs also show in the sidebar "Running now" block.

### Loading (`shared/ui/Loader`)
Every loading state shows one of the brand loaders in `public/brand/motion/` (section 5, "Brand"), never a grey skeleton or a spinner. Pick the motion by the work: `merge` for an experiment run and the app start, `duel` for comparing contenders, `swap` for a re-score, `fill` for long work (an index build, a draft, a testset generation), `trace` inline in a picker, a row or a busy button, and `pulse` for anything else. Pick the size by the slot: `page` for a whole screen body (72px), `block` for a panel, a section or a drawer (48px), `inline` inside a line (20px, label for screen readers only). A block or page loader names what loads under it ("Loading the experiment"). The loaders have no frame and stop moving when the system asks for reduced motion.

### Errors and empty states
Errors are inline, near what failed, with `role="alert"`, an `AlertIcon`, a Coral title, and a Silver sentence that says how to fix it. Something the user should know that is not a failure (a repeated name that becomes "Name (2)") is a notice: `Alert tone="notice"`, with `role="status"`, the violet `--tint-brand` fill and an `Info` icon. Never Coral, and never a reason to stop the user. An empty state says what will appear there and has the action that creates the first item. It has no frame: a 40px icon tile, a title, one sentence and the action, centred on the parent surface.

### Diagrams
Pipeline stages are 8px-radius nodes on Carbon with a teal 1px inset, joined by 1.5px teal connectors. LLM stages use the violet tint. Scoring stages use the teal tint. Teal is for diagrams only. An animated or drawn diagram sits on one Obsidian canvas with no stroke; the lists inside it are Carbon rows with no stroke, and its groups are labels, not boxes.

### Concept loops (`shared/ui/explainer/LoopCard`)
A label that names a concept a first-time user may not know plays a three second loop on hover, on keyboard focus and on a tap. The card (a floating layer) holds the name, one question, the drawing, which way is better for a metric, and one quiet line. It never opens by itself, closes on Escape, scroll and leave, and shows the finished frame under reduced motion. Text is 11px or larger. Inside a drawing, teal is what was found, violet is the model, Live Wire is the answer (the one use of Live Wire outside the primary action), and Coral is only for something made up or failed. Do not add a loop to a control that its label explains.

---

## 8. Predictability

These rules come from a critique of the whole console: each one fixes a mistake that showed up on more than one screen. Check every UI change against them, the same way as the earned containers, the button ladder and the navigation levels.

1. **One name per thing.** An architecture, a metric, a role or a record has one label on every screen, read from one source (the strategy catalog, `ROLE_LABELS`, the metric columns). Never a short label in one place and a long one in another, and never two words for one score ("correct", "quality", "judge score"). Everything that scores an answer is a metric; one the user wrote is "your metric", never an evaluator.
2. **Names, not numbers.** A contender or a record shows by its name in every table, chart head, drawer title and tooltip. A position ("1", "2 against 3") is never an identifier. A contender gets a name made from what it changes (`contenderName`), and the user can type another one. On every experiment screen a contender shows by its marker and its short name ("▲ Simple + Rewrite"): the marker is a shape given in contender order, never a number, and it tells apart two contenders with the same short name. The short name is the saved name up to 28 characters, else the architecture and its query techniques. The Contenders key at the top of the Setup tab is the one place that holds the full name and the setup of each marker.
3. **One answer per question.** A screen gives one answer to "who is best": the quality verdict. Other panels are evidence and never crown their own winner. A pairing inside the even band (45% to 55%) reads "even" in a neutral tone; only a clear win is violet.
4. **One format per value.** A score is a percentage everywhere it shows, never a 0 to 1 decimal in one view and a percentage in another. Times use `formatSeconds` or `formatStageTime`, costs `formatCost`. A cost that a plan covers passes `isEstimated` to `formatCost`: it shows as "≈ $0.42", and its view shows `EstimatedCostNote`.
5. **Same task, same place.** Actions on the whole record sit in the page header; actions of one tab sit at the top of that tab; Rename and Delete sit in the Details tab. One task has one entry point (Compare with another experiment is the header picker, nowhere else).
6. **Back returns to the screen that opened it**, with its tab and filters (section 6, rule 3). A link from another screen sends its origin in a search param (`fromTestset`, `knowledgeBase`, `from`).
7. **Data gets the width.** The workspace is wide enough that a comparison table does not scroll sideways while the window has empty space. Two comparison tables stack; they never sit side by side and clip their last column.
8. **State shows the same way in every list.** A record with a state has a Status column with a `StatusPill` and a status filter in the toolbar. Failures show on the row and in the sidebar status line.
9. **A failure says its cause in the console.** An error names what failed, where and why (the run, the question, the stage, the message). Never "check the backend logs".
10. **Coral is for failures only.** A wrong answer or a lost pairing is a result, not an error: it takes a neutral tone. A failed run is coral.
11. **Paid work shows its size first.** An action that starts paid model calls shows how many before the click (`describeModelCalls`). One that spends money without making anything new (Re-score) asks for a second step: its drawer shows the decision call count before its action.
12. **Summary first in dense forms.** Repeated items (contenders) show as one line that says what differs; one item is open at a time. Rare settings (parallel runs) sit under an Advanced collapsible.
13. **Controls look like what they do.** An on and off choice is a switch (`role="switch"` with a track), never a grey bar that reads as a text field. A choice between more than four options is a `Select`, not a segmented control.
14. **Unsaved work asks before it is lost.** A form that is not saved warns before a navigation or a reload throws it away (`useBlocker`).
15. **No frame in a data canvas.** A table inside a `Panel` has no frame of its own; the panel is already the canvas.
16. **A label says what it names.** A field label names its record ("Experiment name", "Connection name", "Test set description"), never a bare "Name" or "Description", and a name field has one hint line that says where the name shows. A form adds no heading that only repeats the page or step title ("Setup", "Details", "Evaluator").

Self-check before a UI change is done: for each label, number, action and colour you added, check that the same thing has the same name, format, place and tone on every other screen.

---

## 9. Motion

- Feedback: 150ms color and background transitions.
- The sidebar width changes in 200ms, linear.
- Running LEDs pulse (1.6s). Running pill icons turn (1.6s linear).
- Respect `prefers-reduced-motion`: all animation stops.
- No entrance animations on page load.

---

## 10. Do and do not

### Do
- Open every screen with the page header, then a figure strip of real totals, then panels.
- Show live state in the sidebar and top bar, from the API.
- Put an icon on every label that names a field, a metric or a section.
- Use one Live Wire button per screen, with a leading icon. On a section screen it opens its own screen with a Back arrow.
- Give every other action the lightest rung of the weight ladder: `text` and `icon` on items, `secondary` once per region, `quiet` for Cancel, Back and Try again.
- Use mono text for ids, models, paths, numbers and step names.
- Separate surfaces with tone and hairlines.
- Group content with a heading, space and one hairline before you reach for a box.
- Show a list of records as a `DataTable`: real column headers, sortable columns, checkboxes only where a bulk action exists, and the selected row in Graphite.
- Give every text action and link an icon: the verb icon first, `ArrowRightIcon` last for another screen, `ExternalLink` last for another site.
- Open a detail, an editor or a chooser with its own actions as a level 2 screen, with a Back arrow above its page header.

### Do not
- Use hero headlines, display type above 32px, testimonial or logo-strip layouts, or marketing copy.
- Use drop shadows for depth, or gradients for decoration.
- Use Live Wire for anything other than the primary action.
- Put a filled button (`primary` or `secondary`) on a row, card or table row, or repeat the same filled button on every item.
- Ship an icon-only button without `IconButton` (tooltip and accessible name).
- Use teal for text or buttons, or coral for anything that is not an error.
- Show an icon without a label or an accessible name.
- Invent numbers. A figure with no data shows the brand loader while loading and is hidden when the API has no value.
- Put body text below 14px, or use em-dashes in UI copy.
- Add a frame without one of the four roles in "Earned containers", or put a frame inside a frame (controls and the current selection are the only exceptions).
- Put a vendor logo, a fact or a list item in its own tile or well.
- Draw a list of records as plain rows with a fake header, or put a table canvas inside a `Panel`.
- Leave a text action or a link without an icon.
- Open a drawer or a dialog from another drawer or dialog, give a drawer a Back button, or show a level 2 screen in a drawer.
- Open a drawer or a dialog from the primary action of a screen.

---

## 11. Agent quick reference

- Surfaces: `#000000` canvas, `#0e0f11` panel and sidebar, `#141617` nested, `#1d2023` raised.
- Text: `#ffffff` strong, `#cfcfd3` body, `#a1a1aa` muted, `#8d8d96` subtle.
- Border: `#303438` hairline, `#3a3d40` strong.
- Signals: `#b6abff` healthy and brand, `#ffffff` running, `#ff8a7a` failed, `#61626b` ring for idle.
- Primary action: `#eef35f` button with black text, one per screen.
- Button ladder: `primary` once per screen, `secondary` once per region, `quiet` for Cancel/Back/Retry, `text` and `icon` on items, `tone="danger"` plus `ConfirmButton` for destructive actions.
- Lists of records: `DataTable` only. Text actions and links always carry an icon.
- Diagrams: `#00cbaa`.
- Radii: 12px panels, 8px buttons and inputs, 6px pills and chips, fully round only for dots and bars.
- Frames: only floating layers, controls, the current selection and data canvases. No frame inside a frame.
- Fonts: Inter 400/500, JetBrains Mono for data.
- Icons: Ragson icons from `@/shared/ui/icons` (rules and recipe in `ICONS.md`), 1.5px line, one signal part that turns violet at 20px and larger; every icon imported from that module, never from `lucide-react`.
- Navigation: level 1 is the sidebar section, level 2 is a child route in the same section with a `BackLink`, level 3 is one drawer or dialog. No drawer on a drawer. The primary action of a section opens a level 2 screen.
- Predictability: one name, one format and one place per thing; names, never numbers; one verdict per screen; coral only for failures; paid work shows its size first (section 8).
