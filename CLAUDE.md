# rag-architectures

The project rules live in `AGENTS.md` and the UI rules live in `DESIGN.md`. Both apply to every change; this file only imports them and names the two UI checks that every frontend change must pass.

@AGENTS.md
@DESIGN.md

## UI checks before a frontend change is done

1. **Earned containers** (`DESIGN.md` section 4). Name the role of every frame you added: floating layer, control or status signal, current selection, or data canvas. Remove any frame without one. No frame inside a frame, except a control or the current selection.
2. **Button weight ladder** (`DESIGN.md` section 7). Name the rung of every button you added: `primary` once per screen, `secondary` once per region, `quiet` for Cancel, Back and Try again, `text` and `IconButton` on rows, cards and table rows. Destructive actions use `ConfirmButton` with `tone="danger"`.

Changes in `apps/web-frontend-ui` also follow `apps/web-frontend-ui/project-architecture.md` (rules 14 and 17 hold these two checks).
