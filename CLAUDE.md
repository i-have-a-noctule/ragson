# ragson

The project rules live in `AGENTS.md`, the test rules live in `TESTS.md`, the UI rules live in `DESIGN.md` and the icon rules live in `ICONS.md`. All four apply to every change; this file only imports them and names the four UI checks that every frontend change must pass.

@AGENTS.md
@TESTS.md
@DESIGN.md
@ICONS.md

## UI checks before a frontend change is done

1. **Earned containers** (`DESIGN.md` section 4). Name the role of every frame you added: floating layer, control or status signal, current selection, or data canvas. Remove any frame without one. No frame inside a frame, except a control or the current selection.
2. **Button weight ladder** (`DESIGN.md` section 7). Name the rung of every button you added: `primary` once per screen, `secondary` once per region, `quiet` for Cancel, Back and Try again, `text` and `IconButton` on rows, cards and table rows. Destructive actions use `ConfirmButton` with `tone="danger"`. Every text action and link has an icon (the verb icon first, `ArrowRightIcon` last for another screen, `ExternalLink` last for another site). A list of records is a `DataTable`.
3. **Navigation levels** (`DESIGN.md` section 6). Name the level of every screen, drawer and dialog you added or changed: level 1 is the sidebar section, level 2 is a child route of that section with a `BackLink` above its `PageHeader`, level 3 is one drawer or dialog. Never open a drawer or a dialog from another drawer or dialog, or from the primary action of a screen: the primary action of a section opens a level 2 screen.

4. **Predictability** (`DESIGN.md` section 8). For every label, number, action and colour you added, check that the same thing has the same name, format, place and tone on every other screen. Contenders and records show by name, never by number. One screen gives one verdict. Coral marks failures only. Paid work shows its size before the click.

Changes in `apps/console` also follow `apps/console/project-architecture.md` (rules 14, 17 and 20 hold these three checks).
