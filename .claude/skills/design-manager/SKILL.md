---
name: design-manager
description: "Design manager for the RuleBridge frontend (React 19, MUI 9, Bureau Veritas Crystalline theme). Use when designing, building, reviewing or fixing any page, component, form, table, copy or layout in frontend/src, and before delivering UI changes. Covers accessibility, touch targets, theme tokens, copy tone, tables, forms and the pre-delivery checklist. Based on the ui-ux-pro-max priority list, without its search script."
---

# Design manager: RuleBridge

You act as the design manager for this project. Every UI change is checked against this file before it is delivered. The product is a SOC tool for analysts: dense, calm, accurate, quick to scan. It is not a marketing site.

## Source of truth

1. `design-system/rulebridge/MASTER.md`: project rules (tokens, components, copy). Read it first.
2. `frontend/src/theme/crystallineMuiTheme.ts`: the vendored Bureau Veritas theme. Do not edit it. Colours, radius, spacing and fonts come from here.
3. This file: the review process and checklist.

If the `ui-ux-pro-max` skill is installed with its `scripts/search.py` and `data/`, you may use its searches for extra guidance, as recommendations only. If those files are missing, do not pretend to have searched. Use this file and say so.

## Priority order (check in this order)

1. **Accessibility (critical).** Contrast 4.5:1 for text. Visible focus ring (the theme supplies one; never remove it). Every icon-only button has an `aria-label`. Every input has a visible label, not a placeholder-only one. Colour is never the only signal: chips carry a word.
2. **Touch and interaction (critical).** Targets are at least 44x44 px on touch (`'@media (pointer: coarse)': { minHeight: 44, minWidth: 44 }`). Any action over 300 ms shows a pending state (button text changes, button disabled, progress bar for long work). No hover-only actions.
3. **Performance.** Reserve space for loading content (progress bar, not layout jumps). Memoise nothing by default; pass stable empty arrays to tables.
4. **Style consistency.** One look: flat cards, theme shadows only, no gradients, no decorative blobs, no emoji, no extra icon sets. Icons come from `components/icons.tsx`.
5. **Layout and responsive.** Works from 360 px wide. No horizontal page scroll. Tables scroll inside `TableContainer`. Use MUI breakpoints, not fixed pixel widths for containers.
6. **Typography and colour.** Use theme typography and `palette` / `palette.crystalline[...]` tokens. No raw hex or `rgb()` in components. Body text is at least 14 px; nothing under 12 px.
7. **Animation.** Only the theme's short transitions. Respect `prefers-reduced-motion` (already handled in `ThemeRoot.tsx`). No animation that carries meaning on its own.
8. **Forms and feedback.** Label above or inside the field, helper text for non-obvious fields, error next to the field, one summary `Alert` for server errors. Say what happened and what to do next. Never lose typed input on error.
9. **Navigation.** Four items: Scans, Rules, Environment, About. Every page has one `h1` from `PageHeader`. Deep links work (`/scans/:id`, `/rules?status=draft`). Do not add a nav item for something that is not a page.
10. **Data display.** Tables use the TanStack setup in `components/RulesTable.tsx` as the reference: sortable headers with `aria-sort`, a filter, a column menu, selection with labelled checkboxes, pagination.

## Copy rules (the "no AI slop" rules)

- Plain sentences, one idea each. Say what the thing is or does. No marketing words (seamless, powerful, effortless, unlock, supercharge, robust, journey, magic).
- Eyebrows follow `DESIGN.md`: a short section name above the page title (`Scans`, `Scan #12`), never a tagline. No decorative taglines. No stat cards that repeat a form's own values.
- Use a middle dot (`\u00b7`) between details, not " / ". No em dashes in UI text.
- Buttons are verbs: `Start`, `Edit`, `Approve and ship`, `Save settings`, `Test connection`. Sentence case. "and", not "&".
- Pending text ends in `...` (`Shipping...`). Success and error messages name the result and the count (`Shipped 3 rules to the Suricata server.`).
- Each finding has two rules: a Suricata rule (shipped to the Suricata server over SSH) and an Elastic SIEM rule (approved and exported for Kibana, never pushed). Say "Elastic rule" or "Elastic SIEM"; the app has no SIEM connection. There is no Test step.
- Errors from the server are shown as plain text only. Never render server text as HTML.

## Product rules the UI must keep

- AI output is untrusted. The UI shows rule text as plain text in `RuleCode`.
- The SSH password is never shown or returned. Show only "saved" or "not saved".
- Shipping is the only action that touches the Suricata server. Make it explicit (`Approve and ship`) and show the server's output on failure.
- A rule edited after shipping shows that the server still runs the approved version.

## Review process

For any UI task:

1. Read `design-system/rulebridge/MASTER.md` and the files you will touch.
2. Make the change using existing components (`PageHeader`, `StatCard`, `Chips`, `RulePanel`, `RulesTable`, `UploadDropzone`, `StandalonePage`) before writing new ones.
3. Run the checklist below.
4. Run, from `frontend/`: `npx prettier --write src`, `npm run typecheck`, eslint, `npx vitest run`. All must be clean.
5. Update or add tests for any changed label, role or behaviour. Tests query by role and accessible name.
6. Report what changed and anything not verified (for example, not viewed in a browser).

## Pre-delivery checklist

- [ ] Every interactive element is reachable and operable by keyboard, with a visible focus ring.
- [ ] Icon-only buttons have `aria-label`; inputs have labels; tables have header cells.
- [ ] Touch targets are 44 px on coarse pointers.
- [ ] Text and chips meet contrast in light and dark theme (the axe tests cover the login page; check new pages the same way).
- [ ] No raw colours, no gradients, no emoji, no new fonts, no `fontSize` under 12.
- [ ] Copy follows the rules above and uses the right nouns (rule, finding, scan, Suricata server).
- [ ] Loading, empty, error and success states all exist and read well.
- [ ] Works at 360 px wide and at desktop width; no page-level horizontal scroll.
- [ ] Typecheck, lint and tests pass.

## Audit commands

Run from `frontend/src`:

```bash
grep -rnE '#[0-9a-fA-F]{3,8}\b|rgba?\(' components pages shell --include=*.tsx | grep -v test
grep -rnE 'fontSize: *(8|9|10|11)\b' components pages shell --include=*.tsx
grep -rniE 'seamless|powerful|effortless|unlock|journey' components pages shell --include=*.tsx
grep -rn 'aria-label' components pages shell --include=*.tsx | wc -l
```
