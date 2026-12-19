# RuleBridge design system (master)

The single source of truth for how the RuleBridge frontend looks and reads. The `design-manager` skill (`.claude/skills/design-manager/SKILL.md`) enforces it. Page-specific exceptions go in `design-system/rulebridge/pages/<page>.md` and override this file.

## Product

Internal SOC tool. Analysts upload a vulnerability scan, review two rules per finding (a Suricata rule and an Elastic SIEM rule), ship approved Suricata rules to a Suricata server over SSH, and export approved Elastic rules for Kibana. Rules that an earlier scan already has are shown crossed out. Dense, calm, and easy to scan. Light and dark themes.

## Stack

React 19, MUI 9, react-query, react-router, TanStack Table 9, Vite, vitest. No Tailwind, no shadcn. Use MUI components and the theme.

## Foundation

- Theme: Bureau Veritas Crystalline, vendored at `frontend/src/theme/crystallineMuiTheme.ts`. Never edit it. Tokens are read with `theme.palette.crystalline['<token>']`.
- Font: Arial, Helvetica, sans-serif (theme). Monospace for rule text only (`RuleCode`, rule editor).
- Spacing scale: 4, 8, 12, 16, 24, 32. In MUI `sx`, use the spacing units (1 = 8 px).
- Radius: 4 base, 8 card, 12 chip and login fields.
- Shadows: only those the theme gives. No custom shadows, no gradients, no blurred shapes.
- Icons: `components/icons.tsx` only. Decorative icons are `aria-hidden`.

## Layout

- Shell: sidebar (Scans, Rules, Environment, About), sticky header with theme toggle and a user menu, footer.
- Page: `PageHeader` (eyebrow, one `h1`, one-sentence intro), optional row of `StatCard`s (only when the numbers are not shown elsewhere on the page), then content in `Card`s.
- Login and error pages use `StandalonePage`: one centred card, no panel, no background shapes.
- Action rows: filters on the left, the primary action on the right (`variant='contained'`), secondary actions `outlined`.

## Components

| Need | Use |
|------|-----|
| Page title | `PageHeader` |
| Number summary | `StatCard` |
| Severity, review state, ship state, rule kind | `SeverityChip`, `StatusChip`, `DeployChip`, `KindChip` (each shows a word) |
| Empty view | `EmptyState` (icon, one sentence, next action) |
| Loading view | `LoadingSkeleton` shaped like the content |
| Rule text | `RuleCode` (plain text, colour-coded, copy button) |
| One rule with Edit and Approve and ship | `RulePanel` |
| List of rules | `RulesTable` (sort, filter, columns, selection, pagination) |
| File upload | `UploadDropzone` (button is the keyboard path) |

## States

Every data view has four states: loading (skeletons shaped like the content, with an `aria-label`), empty (one sentence and the next step), error (`Alert severity='error'` with a retry hint), success.

## Copy

- Sentence case. Plain words. One-sentence page intros.
- Buttons: `Start`, `Edit`, `Update rule`, `Approve and ship` (Suricata), `Approve` (Elastic), `Approve all (N)`, `Approve selected (N)`, `Save settings`, `Test connection`, `Export JSON`, `Elastic rules (N)`, `Delete scan`.
- Pending: `Shipping...`, `Saving...`, `Connecting...`, `Signing in...`.
- Separator between details: middle dot.
- Forbidden words: Test (as a rule step) and marketing filler.

## Accessibility and touch

- Contrast 4.5:1, focus ring always visible, keyboard operable.
- 44 px targets on coarse pointers for all buttons and icon buttons.
- Numeric fields use `inputMode='numeric'`. Password fields use `autoComplete`.
- Sort state is exposed with `aria-sort`; row checkboxes are labelled (`Select rule 1000001`).

## Known gaps to fix

- The Environment form has no inline field validation; errors only appear in a summary alert.
- No browser-based or screenshot check exists yet; verify new screens in light and dark theme by eye.
