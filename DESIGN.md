# RuleBridge UI Upgrade — Design Specification

## Product Context

Internal SOC tool. Analysts upload vulnerability scan results, review one Suricata rule per finding, and ship approved rules to a Suricata server over SSH. Dense, calm, and easy to scan. Light and dark themes.

## Visual World: "Crystalline Operational"

A refined evolution of the Bureau Veritas Crystalline design system — purposeful, not decorative. Every surface serves the analyst's workflow: upload → review → ship.

### Core Principles

1. **Scanability over beauty** — Information density respects the analyst's need to process many findings quickly
2. **State clarity** — Every rule/finding shows its status at a glance (draft, approved, shipped, failed)
3. **Operational calm** — Restrained color, no gratuitous motion, focus on content
4. **Trustworthy feedback** — Actions (ship, save, test) give unmistakable confirmation

### Color Strategy (Crystalline Tokens)

| Role | Light | Dark | Usage |
|---|---|---|---|
| Brand | `#000261` | `#8b8eff` | Primary actions, active nav, focus rings |
| Brand-teal | `#007580` | `#00c4d6` | Secondary accent, eyebrow text, success hints |
| Surface | `#f8fafc` | `#16161f` | Page background |
| Card | `rgba(255,255,255,0.8)` | `rgba(28,28,39,0.85)` | Content containers |
| Border | `#e2e8f0` | `#2d2d3d` | Dividers, input borders |
| Text | `#1b1c1c` | `#e2e4ea` | Primary content |
| Text-muted | `#64748b` | `#8b90a8` | Secondary content, placeholders |
| Severity chips | Per-severity tokens | Per-severity tokens | Critical/High/Medium/Low/Minimal |
| Status chips | Warning/Success/Slate/Error | Warning/Success/Slate/Error | Rule state, deploy state |

**No new colors.** All values come from `crystallineTokens`. The upgrade uses existing tokens more intentionally.

### Typography

- **Font**: Arial, Helvetica, sans-serif (theme default) — keep, it's operational
- **Mono**: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` — rule text only
- **Scale**: h1=30px, h2=26px, h3=22px, h4=20px, h5=18px, h6=16px, body=14px, caption=12px, micro-label=11px (uppercase, +2.2px tracking), eyebrow=10px (uppercase, +3px tracking)
- **Tracking**: Headings -0.75px to -0.45px; body normal; micro-labels +2.2px

### Spacing & Radius

- **Scale**: 4, 8, 12, 16, 24, 32 (MUI spacing unit = 8px)
- **Radius**: base=4, card=8, chip=12, badge=2
- **Card padding**: 24px desktop, 16px mobile

### Shadows & Depth

Only theme-provided shadows. No custom shadows, no gradients, no blurred shapes except:
- Header: 12px backdrop blur (glass)
- Cards: 6px backdrop blur (glass) — optional, falls back to opaque
- Dialogs/menus: theme shadow-lg

### Motion Thesis

**Focal moment**: FileDrop upload — the "shatter" removal and progress ring are the authored moments. Everything else is feedback/continuity.

| Interaction | Duration | Easing | Property |
|---|---|---|---|
| Button press | 100ms | ease-out | transform scale |
| Hover lift (cards) | 150ms | ease-out | translateY(-1px) |
| Drawer open/close | 200ms | cubic-bezier(0.16,1,0.3,1) | transform |
| Theme toggle | 200ms | ease-out | color/background cross-fade |
| Table row expand | 200ms | ease-out | height/opacity (Collapse) |
| Alert appear | 200ms | ease-out | slide + fade |
| Reduced motion | 0ms | — | opacity/color only |

**No** page-load choreography, no stagger on every list, no parallax, no decorative loops.

---

## Section-by-Section Upgrade Plan

### 1. Shell (Sidebar, Header, Footer)

**Current**: Functional but static. No micro-interactions.

**Upgrades**:
- Sidebar: Active nav item gets 3px left accent bar (brand), subtle hover lift on items, smoother drawer animation
- Header: Theme toggle with icon morph (moon↔sun), user avatar with dropdown menu (profile, settings, sign out), server status pill with live indicator
- Footer: Version badge, theme-aware copyright
- Focus rings: Consistent 2px brand-indigo ring on all focusable elements
- Mobile: Hamburger animates to X, drawer slides with backdrop

### 2. Login Page (Standalone)

**Current**: Clean but minimal. No brand moment.

**Upgrades**:
- Centered card with subtle animated background blob (theme-aware, reduced-motion safe)
- Logo animates in (fade + slide up, 400ms stagger)
- Form fields: micro-label animation on focus, inline validation feedback
- Submit button: loading state with spinner, disabled state
- Error alert: shake animation on appear
- Copyright: theme-aware, smaller

### 3. Scans Page (Landing / Dashboard)

**Current**: Upload dropzone + plain table of previous scans.

**Upgrades**:
- **PageHeader**: Eyebrow "Scans", title "Scans", one-sentence intro
- **Upload zone**: FileDrop stays (it's excellent), but with better visual integration — card background, clearer drop target, progress ring animation
- **Empty state**: Illustrated (upload icon), "No scans yet — upload a results.json to begin", primary CTA button
- **Scan list**: Replace table with **scan cards** (grid on desktop, stack on mobile)
  - Each card: filename, upload date, findings/rules/shipped counts as StatCard row, status badge, "Open" button
  - Hover: subtle lift, border highlight
  - Click card → navigate (not just button)
- **Stats bar** (above list): 4 StatCards — Total scans, Total findings, Rules written, Rules shipped
- **Loading**: Skeleton cards (3-4) with pulse animation
- **Error**: Alert with retry button

### 4. Scan Detail Page

**Current**: PageHeader + 3 StatCards + action row + FindingCard grid.

**Upgrades**:
- **PageHeader**: Eyebrow "Scan #123", title = filename, subtitle with scan meta (date, findings count)
- **StatCards**: 4 cards — Findings, Rules to review, Approved, Shipped (with tones)
- **Action row**: Left = "All scans" link, Right = primary "Approve and ship all (N)", secondary "Export JSON"
- **Findings list**: Cards with better visual hierarchy
  - Header row: SeverityChip + Finding title (h6) + Target (body2)
  - AI summary: collapsible, with category chip
  - Description: body text
  - CVEs: outlined chips
  - **RulePanel** inline (see Rule Editor upgrades)
- **Empty findings**: "No findings in this scan"
- **Loading**: Skeleton finding cards
- **Sticky action bar** (mobile): Ship all button stays accessible

### 5. Rules Table Page

**Current**: TanStack Table with filters, selection, pagination, expandable rows with RulePanel.

**Upgrades**:
- **PageHeader**: Eyebrow "Rules", title "Rules", intro sentence
- **Filter bar**: Scan filter (chip with delete), Status filter (4 StatCards as toggle buttons), Search field
- **StatCards row**: Total, To review (warning), Approved (info), Shipped (success) — clickable filters
- **Table**: 
  - Columns: Select, SID, Finding (severity + title + scan link), Target, State (StatusChip + DeployChip)
  - Column visibility menu (keep)
  - Row hover: subtle background
  - Row selection: brand accent left border + checkbox
  - Expand: smooth Collapse animation, RulePanel inside
- **Action bar** (sticky bottom on mobile, top on desktop):
  - Selected count badge
  - "Approve and ship selected (N)" — outlined
  - "Approve and ship all (N)" — contained primary
  - "Columns" menu
- **Empty state**: "No rules match this filter" or "No rules yet — upload a scan"
- **Loading**: Skeleton table rows (5)
- **Virtualization**: For 1000+ rows (future)

### 6. Rule Editor (RulePanel)

**Current**: CodeBlock (read) ↔ TextField (edit), Edit/Approve buttons, history accordion.

**Upgrades**:
- **Read mode**: CodeBlock with syntax highlighting (Suricata rule grammar), line numbers, copy button
- **Edit mode**: 
  - Monaco editor (or textarea with Prism highlighting) — monospace, line numbers, bracket matching
  - Inline validation: SID format, required fields (msg, sid, rev), syntax errors
  - Diff view: show changes vs. original (green/red line markers)
  - "Update rule" primary, "Cancel" secondary
- **Status chips**: Always visible (StatusChip + DeployChip + Edited chip)
- **Approve flow**: 
  - Primary button: "Approve and ship" (or "Shipped" if deployed)
  - Loading: "Shipping..." with spinner
  - Success: toast + row update
  - Error: inline alert with server output
- **History**: Accordion with timestamps, actions, users, outcomes
- **Keyboard**: Ctrl+Enter to save, Escape to cancel

### 7. Environment Page

**Current**: Form with cards per section, inline validation only on submit.

**Upgrades**:
- **PageHeader**: Eyebrow "Environment", title "Environment", intro
- **Sections**: Target, Suricata Server, SSH Credentials, Rules Path, Host Key
- **Inline validation**: Real-time (on blur), error message under field, red border
- **Password field**: Show/hide toggle, helper text context-aware
- **Test connection**: Button with loading state, result alert with details (user, sudo, suricata version)
- **Save**: Primary button, loading "Saving...", success toast
- **Host key**: Display with copy button, "Forget" checkbox
- **Connection status pill** in header: Connected/Disconnected/Unknown with live check

### 8. Empty / Error / Loading States (Cross-cutting)

**Patterns**:
- **Empty**: Illustration (icon), one-sentence explanation, primary action button
- **Error**: Alert (error) + inline retry action, descriptive message
- **Loading**: Skeletons matching content shape (cards, table rows, stat cards)
- **Skeleton**: Pulse animation (theme-aware), same dimensions as real content
- **No spinners** for content areas; only LinearProgress for page-level loads

### 9. Data Visualization (Future / Nice-to-have)

- **Severity distribution**: Horizontal bar chart (5 bars, severity colors) — Scan detail + Rules page
- **Shipping progress**: Linear progress bar with segments (shipped/pending/failed)
- **Scan timeline**: Vertical timeline of uploads with status dots
- **Rule velocity**: Sparkline of rules written/shipped per week (Environment or dashboard)

---

## Implementation Order

1. **Design tokens & theme verification** — Ensure Crystalline tokens are correctly wired
2. **Shell upgrades** — Sidebar, Header, Footer (affects every page)
3. **Login page** — Standalone, good test of theme/animations
4. **Scans page** — Landing page, new scan card pattern
5. **Scan detail page** — Finding cards, RulePanel integration
6. **Rules table page** — Table upgrades, filter bar, action bar
7. **RulePanel (editor)** — Syntax highlighting, diff, validation
8. **Environment page** — Inline validation, connection status
9. **Cross-cutting states** — Skeletons, empty/error patterns
10. **Data viz** — If time permits

---

## Component Library Additions

New components to create:
- `ScanCard` — Scan list item (replaces table row)
- `StatCardRow` — Row of 3-4 StatCards with consistent spacing
- `FilterChip` — Clickable filter pill (used in Rules page)
- `Skeleton` — Base skeleton component (Card, TableRow, StatCard, Text)
- `EmptyState` — Illustrated empty state with action
- `CodeBlock` → `RuleCodeBlock` — Syntax highlighted rule display
- `RuleEditor` — Monaco/Prism-powered editor
- `ConnectionPill` — Live status indicator
- `PageHeader` — Already exists, verify usage
- `ActionBar` — Sticky action row pattern

---

## Accessibility Checklist

- [ ] All interactive elements keyboard accessible
- [ ] Focus visible on every focusable element (2px brand-indigo ring)
- [ ] ARIA labels on icon buttons, status indicators
- [ ] Color never sole indicator (chips have text, icons have labels)
- [ ] Reduced motion respected (no spatial animation)
- [ ] Contrast ≥4.5:1 on all text
- [ ] Screen reader announces state changes (alerts, toasts, expansions)
- [ ] Tab order logical
- [ ] Touch targets ≥44px on coarse pointers

---

## Performance Budget

- Initial JS bundle: <200KB gzipped
- Theme toggle: <50ms
- Page navigation: <200ms (React Query cache)
- Table 1000 rows: Virtualized, <100ms render
- Animations: 60fps on 5-year-old hardware

---

## Verification

Before marking any section done:
1. View in light and dark theme
2. Test at 320px, 768px, 1024px, 1440px
3. Keyboard-only navigation
4. Screen reader (NVDA/VoiceOver) spot check
5. Reduced motion enabled
6. Slow network throttle (3G)
7. Console error-free