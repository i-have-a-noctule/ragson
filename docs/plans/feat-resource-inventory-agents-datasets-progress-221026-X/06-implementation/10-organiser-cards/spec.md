# Organiser Cards Implementation

## Overview

In the wizard's Organise step, the two organiser cards ("Local clustering" and "Agentic") are squeezed side by side inside the step panel. Verified at 1280px: the summary text and the `Uses sentence-transformers/all-MiniLM-L6-v2` line overflow past the card edge. Make them full-width, one per row, with a horizontal inner layout, and stop long model names from overflowing anywhere.

## Files to Modify/Create

- `apps/web-frontend-ui/src/shared/styles/sections/knowledge-base-authoring.css`:
  - add the `.choice-grid-rows` modifier next to `.choice-grid` (:533-541);
  - add horizontal rules for `.choice-grid-rows .choice-option` (:557-562);
  - add `overflow-wrap: anywhere; min-width: 0` on `.choice-option`, `.choice-summary` and `.choice-note code` (global fix).
- `apps/web-frontend-ui/src/features/knowledge-bases/ui/OrganiseStep.tsx:135,153`: `className="choice-grid choice-grid-rows"` on both the skeleton fieldset and the cards fieldset.

## Implementation Guidelines

```css
/* orientative */
.choice-grid-rows {
	grid-template-columns: minmax(0, 1fr);
}

.choice-grid-rows .choice-option {
	grid-template-columns: minmax(0, 1fr) auto;
	grid-template-areas:
		"title tags"
		"summary tags"
		"note note";
	column-gap: var(--space-4);
	align-items: start;
}
.choice-grid-rows .choice-title { grid-area: title; }
.choice-grid-rows .choice-summary { grid-area: summary; }
.choice-grid-rows .tags { grid-area: tags; justify-content: end; max-width: 16rem; }
.choice-grid-rows .choice-note { grid-area: note; }

@container (max-width: 560px) {  /* or @media if the panel is not a container */
	.choice-grid-rows .choice-option {
		grid-template-columns: minmax(0, 1fr);
		grid-template-areas: "title" "summary" "tags" "note";
	}
}

.choice-option,
.choice-summary { min-width: 0; overflow-wrap: anywhere; }
.choice-note code { overflow-wrap: anywhere; white-space: normal; }
```

- Use the existing spacing and radius tokens. Check the real token names in `shared/styles/tokens.css`; `--space-4` above is illustrative.
- The selected and focus states of `.choice-card` are unchanged.
- The Source step keeps `.choice-grid` without the modifier, but inherits the overflow fix.

## Dependencies

None.

## Integration Notes

E2E (task 11), in the running app at `/knowledge-bases/new` with a document selected, then "Continue to organise":

- at 1280px, both cards are full width, stacked, and no text crosses the card border;
- at mobile width, the inner layout stacks;
- selecting a card and the "Build the bundle" button behave as before.
