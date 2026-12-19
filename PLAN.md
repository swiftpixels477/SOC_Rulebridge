# RuleBridge: next features

Each phase is small, ships on its own, and ends with every test green
(`docker compose run --rm web pytest -q`, `./scripts/npm.sh run test`, typecheck, lint).
No phase starts before the one before it is committed.

## Decisions (2026-12-18)

| Question | Answer |
|---|---|
| SIEM rule format | Elastic detection rule (KQL query) |
| Who writes rule text | The AI writes both rules; each is strictly validated and stays a draft until a person approves it |
| SIEM rule after approval | Review and export only. No SIEM connection |
| Delete a scan | A delete button next to each previous scan, with a confirm dialog |
| Repeat findings | A new upload is checked against existing rules. A rule that already exists is merged (shown crossed out, linked to the original) and is not shipped again. Only new rules ship |

This reverses the earlier decision (migration 0004) to drop Elastic rules. The two tests that
assert "no SIEM" on the Environment page stay valid: there is still no SIEM *connection*.

## Phase 0: baseline

- [x] Fix the two stale frontend tests (login heading is now "Sign in to RuleBridge").
- [ ] ~~First git commit~~ (skipped at the user's request; no git baseline to roll back to)

## Phase 1: About and tutorials page (frontend only) — done

- New route `/about`, nav item "About".
- Sections: Goal of the app; How it works (upload → AI review → two rules per finding →
  duplicate check → human review → ship Suricata / export Elastic); Tutorials, step by step:
  1. Set up the Environment (Suricata server, SSH, test connection)
  2. Upload a scan and read the findings
  3. Review, edit and approve a rule
  4. Ship to Suricata and export the Elastic rule
  5. Repeat scans and duplicates
  6. Delete an old scan
- Static content only, plain text rendering. Test: page renders, nav link works.
- Text for features not built yet is added in the phase that builds them.

## Phase 2: delete a scan — done

- Backend: `DELETE /scans/api/scans/<id>/`. Removes the scan, its findings and rules (cascade).
  Logged. Refused (409) if a ship is running is out of scope; ships are synchronous.
- If the scan had shipped Suricata rules: they are no longer in the app, so the next ship
  rewrites the server file without them. The confirm dialog says so.
- Frontend: delete icon button on each row/card in the Scans list, confirm dialog with the
  filename and counts, list refreshes.
- Tests: delete works, 404 for a missing scan, login required, CSRF required, UI confirm flow.

## Phase 3: duplicate check across scans ("merge") — done

- Each finding gets a `fingerprint`: hash of host, port, protocol, sorted CVEs and the
  normalised title. Stable even though the AI writes different text each time.
- Each rule gets a `normalized` form (rule text without sid, rev and msg; whitespace folded).
- On upload, a new rule is a duplicate when an existing non-duplicate rule of the same kind has
  the same finding fingerprint or the same normalized text. Also checked within the same file.
- Duplicate rules: new status `duplicate`, `duplicate_of` → the original rule. Never shipped,
  never counted as "to review". UI shows them crossed out with "Already exists as SID N
  (scan X)" and a link. The original rule's history gets "seen again in scan Y".
- Deleting the original's scan promotes the oldest duplicate back to a draft, so nothing is lost.
- Upload response reports `new` and `merged` counts; the Scans page shows them.
- Tests: same file twice → all merged; overlapping file → only new ones ship; delete original
  → duplicate promoted.

## Phase 4: two rules per finding (Suricata + Elastic), from templates — done

- `Rule.kind` = `suricata` | `elastic`. Constraint changes from one-rule-per-finding to
  one-rule-per-finding-per-kind. `sid` stays unique for Suricata, null for Elastic.
- Elastic template: a detection rule JSON (`rule_id`, `name`, `description`, `type: query`,
  `language: kuery`, `index`, `query`, `severity`, `risk_score`, `references`). Default query
  ties it to its Suricata rule: `event.module:suricata and rule.id:<sid>`, plus
  `destination.ip` / `destination.port` for the finding.
- Validation: JSON schema, fixed set of keys, field-name allowlist in the query, length caps.
- Ship flow is unchanged for Suricata. Approving an Elastic rule sets it `saved` (no deploy).
- Export: both rules per finding; also a "Download Elastic rules" (NDJSON, the format
  Kibana imports).
- UI: rule panel shows both rules in tabs; Rules page gets a kind filter and chip.
- Migration fills nothing for old scans; a "Generate missing rules" action creates Elastic
  rules for existing findings.

## Phase 5: the AI writes both rules — done

- New prompt asks for both rule texts per finding. The reply stays untrusted:
  - Suricata: existing `validate_rule_text` plus: action must be `alert`, destination must be
    the finding's host and port, keyword allowlist (msg, flow, content, http.*, pcre, nocase,
    classtype, priority, reference, threshold, sid, rev...), sid/rev set by the app, not the AI.
  - Elastic: the phase 4 validator.
- Any rule that fails validation falls back to the template, and its history says why.
- AI-written rules are marked "AI draft" and always need human approval before shipping.
- The proxy still runs with every tool denied; the host address is still never sent (the app
  substitutes it after the reply).
- Tests: valid AI reply used; injected `drop`/`pass`, wrong host, extra sid, bad JSON → fallback.

## Risks

- Phase 4 migration touches the rule constraints; run it on a copy of the dev DB first.
- Phase 5 widens what untrusted input can influence. The validators are the safety net and
  get the most tests.

## Changes made while building (2026-12-18)

- The AI is now called directly at an OpenAI-compatible URL (`AI_API_URL`, LM Studio with
  `qwen/qwen3.8-27b`). `scripts/claude_proxy.py` was removed.
- Rule drafts are a second, best-effort AI call with a time budget; the review call is unchanged.
- Auto-ship on Start skips any finding with an AI-written rule: those always wait for review.
- Elastic rules are paired with their finding's Suricata rule; duplicates and promotion follow
  the pair. Older scans get their Elastic rules with the "Write them" button on the scan page.
