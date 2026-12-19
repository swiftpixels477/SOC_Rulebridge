# RuleBridge: Crystalline redesign (greenfield)

Track: React + MUI (greenfield).

## Audit

The audit reported no frontend surface (exit 3, track `none`). The repository had no templates,
components or stylesheets, so nothing is migrated or removed. The scope question was answered by
the request "go F0".

## Scope

| Item | Status |
|---|---|
| Tokens and MUI theme (TypeScript port) | done |
| Theme cookie `rulebridge_theme`, event `rulebridge:themechange` | done |
| Blocking theme-init script and anti-flash style | done |
| Shell: sidebar, glass header, footer, mobile drawer | needs human check |
| Standalone login page | needs human check |
| Scans page (placeholder) | needs human check |
| 404 page | needs human check |

No page is marked `done` because none has been seen in both themes yet. A browser is needed.

## Decisions

- The theme module is vendored with only the cookie and event names changed. It is typed by a
  wrapper (`src/theme/index.ts`) and excluded from lint and format.
- `tokens.reference.css` is kept only as the drift-test reference. Colours reach the app through
  the MUI theme, so there is no second stylesheet.
- Icons are generated from the pack's SVGs. No icon package was added.
- CSP `style-src` includes `'unsafe-inline'` because Emotion injects style elements at runtime.

## Contrast check

`contrast_check.py` reported 0 failures. The warnings are the pack's own documented near-threshold
pairs (light 13, dark 4). They are inherited from the design system and were not changed.

## Verify (needs a browser)

- [ ] Login page in light and dark.
- [ ] Shell in light and dark: sidebar, header, footer, active nav edge.
- [ ] Set the cookie to `dark`, hard-reload: no light frame at any point.
- [ ] Toggle with a throttled network, reload: no flash.
- [ ] Narrow window (below 1024px): hamburger opens the drawer.
- [ ] Both logos swap correctly with the theme.
- [ ] Native form controls follow the theme.

## Open questions

| Question | Answer |
|---|---|
| Scope of F0 | Shell, login and theme only |
| App name | RuleBridge |
| Screenshots | The user checks in their own browser |
