# Ragson Console: Icons

> **Direction: Signal.** The console draws its own icons from the Ragson bowler. Each icon is a 1.5px line in the colour of the text around it, built from two shapes of the hat (the brim and the crown), and it marks one part, the signal, which turns Signal Violet at 20px and larger.

This file holds the icon rules. `DESIGN.md` section 5, "Iconography", points here. The code is in `apps/web-frontend-ui/src/shared/ui/icons/`:

| File | Holds |
|---|---|
| `icon-drawings.ts` | One `IconDrawing` per icon: its paths on the 24px grid, the role of each path and which part is the signal |
| `icon-drawing.ts` | The `IconDrawing` type and the signal size rule (`SIGNAL_MIN_SIZE`, `signalShowsAt`) |
| `ragson-icon.tsx` | `createRagsonIcon`, which turns a drawing into a component with the props of a lucide icon |
| `index.ts` | **Every icon the app uses**: the Ragson icons, the lucide icons not drawn yet (re-exported under the same `<Name>Icon` names) and the `IconComponent` and `IconProps` types |
| `ragson-icon.test.tsx` | The signal rule and the accessible name |

### One place for every icon

The app takes every icon from `@/shared/ui/icons`, and nothing else imports `lucide-react` (Biome's `noRestrictedImports` rule fails the lint; only `shared/ui/icons/` may import it). So:

- To change how an icon looks, change its drawing in `icon-drawings.ts`. Every screen follows.
- To replace a lucide icon with a new Ragson drawing, change its one line in `index.ts`. The export keeps its name, so no screen changes.
- To use an icon that the module does not have yet, add its lucide re-export to `index.ts` first, then import it from `@/shared/ui/icons`.
- Type an icon prop as `IconComponent` (and its props as `IconProps`), never as a lucide type.

The signal colours live in `shared/styles/shell.css` (`.icon-signal`, `.icon-signal-shape`, `data-signal`, `data-signal-tone`). If this file and the code disagree, the code is correct and this file must be updated.

---

## 1. The four rules

Every Ragson icon follows these four rules. A new icon that follows them belongs to the set; one that breaks them does not.

1. **The brim.** What stands or rests sits on a brim: a flat line whose two ends turn up. It replaces the straight baseline. The flask, the server, the gauge, the layers and the bin lid use it.
2. **The crown.** The part you grab, tune or wear is a crown: a half circle on a flat base. The slider knobs, the bin handle and the hat on the agent use it.
3. **One signal part.** Each icon marks the one part that carries its meaning: the liquid in the flask, the changed slider knob, the status lights of the server. Only this part takes colour. Some icons are all signal (a check, a play triangle); none has two signals.
4. **A soft 24px grid.** A 20px live area inside a 24px box, a 1.5px line, round caps and joins, and a 1.5px corner radius.

The brim and the crown are where the hat shows. Use them where the object really stands or is grabbed; an icon with no base and no grip (a hash, a plus, an arrow) keeps to rules 3 and 4 only. Never add a brim or a crown as decoration.

## 2. Specification

| Property | Value |
|---|---|
| Box | 24 × 24 viewBox. Nothing passes the live area from 2 to 22 |
| Line | 1.5px, `stroke="currentColor"`, round caps and joins, no fill |
| Corner radius | 1.5px; 2px on large bodies (the agent head) |
| Brim | A flat line whose ends turn up: each curl is 22% of the brim's width, the drop is 13% of it. Full width at baseline `y`: `M3 {y}c0.6 1.31 2 2 4 2.3h10c2 -0.3 3.4 -0.99 4 -2.3` |
| Crown | A half circle on a flat base, 5 to 6px wide: `M{x} {y}a2.5 2.5 0 0 1 5 0Z` |
| Signal | One part (one path, or one group of the same meaning such as two status lights) |
| Signal colour | `--accent-brand` (Signal Violet); `--status-error` (Signal Coral) for a failure icon, set with `signalTone: "error"` |
| Signal shapes | A closed signal part (`role: "shape"`) is also filled with the signal colour |
| Signal size | The signal shows at 20px and larger: a `size` of 20 or more, or a slot that draws at 20px (`.page-head-icon`). Below 20px the whole icon is one colour |

### Why the signal waits for 20px

Most icons in the console sit at 12 to 16px inside buttons, pills, labels and table headers. At that size a violet part reads as noise, and it clashes with the colour of its control: black on the Live Wire button, Coral in an alert, violet in a text action. So small icons take one colour from their text, and the signal shows only where an icon stands alone: the page header tile, an empty state, a large figure.

## 3. Use

```tsx
import { FlaskIcon, PlusIcon, type IconComponent } from "@/shared/ui/icons";

<PageHeader icon={FlaskIcon} title="Experiments" />      // 20px slot: violet signal
<Button variant="primary"><PlusIcon size={16} />New experiment</Button>   // one colour
<FlaskIcon size={24} />                                    // violet signal
<AlertIcon aria-label="Failed" size={14} />                // a labelled icon is not hidden
```

- An icon takes the props of a lucide icon (`size`, `color`, `strokeWidth`, `className`, `aria-*`), and its type is `IconComponent`, so a Ragson icon and a re-exported lucide icon fit the same `icon: IconComponent` slot (`PageHeader`, `StatTile`, `IconButton`, `ConfirmButton`, `Label`).
- An icon is `aria-hidden` unless it has an `aria-label`. An icon never stands alone without a visible label or an accessible name (`DESIGN.md` section 5).
- Do not colour the signal by hand. The size and the slot decide it, so every screen agrees.
- Import every icon from `@/shared/ui/icons`. Use a Ragson icon when one exists; a lucide re-export serves only until its drawing ships (section 6).

## 4. The set

Names describe the picture, not one screen, so one icon can serve each meaning that its picture fits.

| Component | Picture | Replaces (lucide) | Meanings in the console | Signal part |
|---|---|---|---|---|
| `FlaskIcon` | A flask on a brim | `FlaskConical` | Experiments, runs | The liquid line |
| `LayersIcon` | A lens over two brims | `Layers` | Knowledge bases, indexes, chunk layers | The top lens (filled) |
| `DatabaseIcon` | A cylinder with a band | `Database` | Testsets, the app database | The middle band |
| `SlidersIcon` | Three lines with crown knobs | `SlidersHorizontal` | Architectures, parameters | The middle knob, the one changed (filled) |
| `PlugIcon` | A plug with a round body | `Plug` | Models, provider connections | The two prongs |
| `ServerIcon` | Two racks on a brim | `Server` | Storage, stores | The two status lights |
| `AgentIcon` | A head that wears the hat | `Bot` | MCP, agents | The hat (crown and brim) |
| `CheckIcon` | A check with a long sweep | `Check` | Done, healthy, selected, make default | All of it |
| `AlertIcon` | A circle with a mark | `CircleAlert` | Failures, needs attention | The mark, in Coral |
| `ClockIcon` | A clock | `Clock` | Time, latency, queued | The hands |
| `GaugeIcon` | A gauge face on a brim | `Target` | Scores, quality | The needle |
| `CoinsIcon` | Two coins | `Coins` | Cost | The front coin (filled) |
| `HashIcon` | A hash | `Hash` | Counts, tokens | The top bar |
| `DocumentIcon` | A page with a folded corner | `FileText` | Documents, sources, passages | The first text line |
| `PlayIcon` | A round triangle | `Play` | Run, play an explainer | All of it (filled) |
| `PlusIcon` | A plus | `Plus` | Add, create | The bar |
| `ArrowRightIcon` | An arrow | `ArrowRight` | A link to another screen | The head |
| `RefreshIcon` | Two turning arrows | `RefreshCw` | Running, refresh, re-score | The two heads |
| `SparklesIcon` | A large and a small star | `Sparkles` | Generate | The small star (filled) |
| `TrashIcon` | A bin whose lid is a hat | `Trash2` | Delete | The lid (crown and brim) |

## 5. How to draw a new icon

Follow these steps for each icon that the console needs next. The concept canvas, "Ragson icon set: concept options" (a private claude.ai artifact of the design owner), shows the steps on the flask and three icons made from them: Judge, Chunk and Rerank.

### Draw it

1. **Keep the metaphor.** Start from the object the console already shows for this meaning (a flask, a plug, a gauge). People know it, so do not invent a new symbol.
2. **Find the base.** If the object stands or rests, draw its base as a brim (section 2) instead of a straight line.
3. **Find the grip.** If a part is grabbed, tuned or worn, draw it as a crown.
4. **Pick one signal.** Choose the one part that shows the state or the changed value. If you cannot name it in two words, the icon says too much.
5. **Draw on the grid.** Use the 20px live area, a 1.5px line, round caps and joins, and a 1.5px radius. Build from straight lines, arcs and the brim; avoid free curves that do not repeat elsewhere in the set.
6. **Check it small.** Look at it at 14px, 16px and 18px in one colour, and at 24px with its violet signal. It must read at 14px without its colour.
7. **Check it in the set.** Put it beside the icons of section 4 at the same size. It must have the same weight, the same optical size and the same corners.

### Add it to the code

1. Add an `IconDrawing` to `icon-drawings.ts`. Name it after the picture (`gaugeDrawing`, never `scoreDrawing`) and give each path its role:
   - `shape`: a closed path that a solid version could fill (a body, a lens, a coin).
   - `line`: an open stroke (a brim, a bar, an arrow).
   - `detail`: a line drawn on top of a shape (a band, a hand, a text line).
   - Set `signal: true` on the signal part only. Add `signalTone: "error"` only for a failure icon.
2. In `index.ts`, add `export const <Name>Icon = createRagsonIcon(<name>Drawing);`. If the icon replaces a lucide re-export, delete that re-export line and keep its export name, so no screen changes. Remove the name from section 6.
3. If you rename an export (only when the old name no longer fits the picture), rename it in every file that imports it in the same change.
4. Add its row to the table in section 4.
5. Run `pnpm --filter web-frontend-ui test` and `pnpm --filter web-frontend-ui build`, then look at it in the console.

```ts
// icon-drawings.ts: a judge's scale, made only from the rules
export const scaleDrawing: IconDrawing = {
	name: "scale",
	parts: [
		{ d: "M12 5v13.5", role: "line", signal: false },
		{ d: "M5 8h14", role: "line", signal: false },
		{ d: "M10.5 5a1.5 1.5 0 0 1 3 0Z", role: "shape", signal: false }, // crown on the post
		{ d: "M5 8l-2.5 5.5M5 8l2.5 5.5M19 8l-2.5 5.5M19 8l2.5 5.5", role: "line", signal: false },
		{ d: "M2.5 13.5a2.5 2.5 0 0 0 5 0Z", role: "shape", signal: true }, // contender A's pan
		{ d: "M16.5 13.5a2.5 2.5 0 0 0 5 0Z", role: "shape", signal: false },
		{ d: "M7 18.5c0.33 0.74 1.1 1.13 2.2 1.3h5.6c1.1 -0.17 1.87 -0.56 2.2 -1.3", role: "line", signal: false }, // brim
	],
};

// index.ts
export const ScaleIcon = createRagsonIcon(scaleDrawing);
```

### Self-check before an icon is done

- [ ] It keeps the metaphor that the console used before.
- [ ] Every base is a brim and every grip is a crown, and neither is decoration.
- [ ] It has one signal part, and you can name it.
- [ ] It stays in the 20px live area, with 1.5px lines and round caps and joins.
- [ ] It reads at 14px in one colour.
- [ ] Its name describes the picture, and its row is in section 4.

## 6. Not drawn yet

These 109 lucide icons are still re-exported from `index.ts` as `<Name>Icon` (for example `Search` as `SearchIcon`). Draw them with section 5, most used first, and take each one off this list when it ships:

`Activity`, `AlignLeft`, `ArrowDown`, `ArrowLeft`, `ArrowLeftRight`, `ArrowUp`, `ArrowUpDown`, `BookOpen`, `Box`, `Boxes`, `BrainCircuit`, `Cable`, `Calendar`, `CheckCheck`, `ChevronDown`, `ChevronRight`, `ChevronUp`, `CircleCheck`, `CircleHelp`, `Columns2`, `Command`, `Copy`, `CornerDownLeft`, `Cpu`, `Download`, `EllipsisVertical`, `Equal`, `Eraser`, `ExternalLink`, `Eye`, `EyeOff`, `File`, `FileUp`, `Filter`, `Flag`, `Folder`, `FolderOpen`, `FolderTree`, `GitCompare`, `GitCompareArrows`, `Globe`, `Grid3x3`, `Hammer`, `HardDrive`, `Heading`, `History`, `Image`, `Info`, `KeyRound`, `Languages`, `LayoutDashboard`, `LayoutGrid`, `Link`, `List`, `ListChecks`, `ListFilter`, `ListOrdered`, `ListPlus`, `ListTree`, `Lock`, `LogIn`, `LogOut`, `Merge`, `MessageSquare`, `MessageSquareText`, `Minus`, `Network`, `Package`, `PanelLeft`, `PanelLeftClose`, `PanelLeftOpen`, `PanelRightOpen`, `Pause`, `Pencil`, `PenLine`, `PlugZap`, `Power`, `Replace`, `Rocket`, `RotateCcw`, `Route`, `Ruler`, `Scale`, `ScatterChart`, `ScrollText`, `Search`, `Settings2`, `Share2`, `ShieldCheck`, `Split`, `Table2`, `Tag`, `Tags`, `Terminal`, `TextCursorInput`, `TextQuote`, `TextSearch`, `Thermometer`, `Timer`, `ToggleLeft`, `TrendingUp`, `Trophy`, `Upload`, `UserPlus`, `UserRound`, `Users`, `Wrench`, `X`, `Zap`.

`CircleCheck` and `CheckCheck` overlap the drawn `CheckIcon`: replace them with it, or draw a circled check that follows the rules.

## 7. Do and do not

### Do
- Import every icon from `@/shared/ui/icons`, and use a Ragson icon whenever one exists.
- Let the size and the slot decide the signal colour.
- Give an icon that stands alone an `aria-label`, or put a visible label next to it.
- Keep names to the picture (`GaugeIcon`), so the same icon serves every meaning it fits.

### Do not
- Import `lucide-react` outside `shared/ui/icons/`, or type a prop with a lucide type.
- Colour an icon's signal by hand, or give an icon two signals.
- Add a brim or a crown where nothing stands or is grabbed.
- Use Live Wire, Circuit Teal or any colour outside the signal rule in an icon.
- Redraw the bowler mark as an icon: the logo stays in `public/brand/` (`DESIGN.md` section 5, "Brand").
