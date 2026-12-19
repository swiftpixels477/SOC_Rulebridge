# RuleBridge

A web console for a student SOC lab. An analyst loads a scan's `results.json`, reviews the
Suricata detection rules proposed for each finding, approves them, and deploys them to the lab's
own Suricata server. Alerts are linked back to findings by SID and sent to the lab SIEM.

Status: upload with validation, AI review, two rules per finding (Suricata and Elastic, AI-drafted
with template fallback), duplicate merging across scans, review and approval, SSH shipping to
Suricata, Elastic export, scan deletion, and an About page with tutorials. Detection rules only
(`alert`, never `drop`).

Try it: sign in, open **Scans**, drop `scripts/sample-results.json`, press **Generate rules**, then
review the drafts on the **Rules** page.

## Requirements

- Docker with Compose. Node and Python on the host are not needed to run or test.
- `openssl` (for the self-signed dev certificate) and `python3` (to generate random secrets).

## Setup

```sh
./scripts/init-env.sh        # creates .env with random secrets (mode 600, git-ignored)
./scripts/gen-dev-cert.sh    # creates secrets/tls/{cert,key}.pem (git-ignored)
docker compose up -d --build
docker compose run --rm web python backend/manage.py createsuperuser   # you choose the password
```

Open <https://localhost:8443/> and accept the self-signed certificate warning. Sign in with the user
you created. More analysts can be added in the Django admin at `/admin/`.

Nothing secret is stored in the repository. `.env`, `secrets/` and key files are git-ignored. The
Suricata SSH key and SIEM credentials (added in M5 and M6) will be Docker secrets, never committed.

## AI

The web container calls an OpenAI-compatible chat completions server directly, for example
LM Studio: `AI_API_URL=http://<lm-studio-host>:1234/v1/chat/completions` and
`AI_MODEL=flipradio_qwen_3.5_9b_deepseek_v4_flash_distillation` in `.env`. Leave `AI_API_URL` empty to turn the AI off (rules then
come from the templates). There is no proxy on the host any more.

Uploads return at once: the findings are stored and the scan is queued. The `worker` container
(`manage.py process_scans`) then works through it, and the scan page shows its progress:

1. **Review**: a category and a short summary per distinct issue (the same title, port,
   protocol and CVEs on any host count once), 20 issues a call.
2. **Rule drafts**: a Suricata rule and an Elastic KQL query per distinct issue, 8 a call.
3. **Rules**: two per finding, written in bulk, with the duplicate check.

All AI calls of one scan share `AI_SCAN_BUDGET` seconds (default 3600); issues not reached in time
get template rules. If the AI is unreachable, the scan gets template rules and a notice says
why. If writing the rules fails, the scan shows Try again.

Host addresses are never sent. The AI writes `$TARGET`, `$PORT` and `$SID` and the app fills
them in. Every AI rule is untrusted: Suricata rules must have the form
`alert <proto> any any -> $TARGET $PORT (...)` and use only allowlisted detection keywords (no
`pcre`, `lua`, `dataset`, `filestore`...); the app always sets `msg`, `sid`, `rev`, `priority`,
references and the threshold itself. Elastic queries may only use allowlisted ECS and Suricata
fields and must match the rule's SID. A draft that fails any check is replaced by the template
and its history says why. AI-written rules are marked "AI draft". Nothing is approved or
shipped on upload: both rules of every finding wait for an analyst.

Settings: `AI_API_URL`, `AI_MODEL`, `AI_TIMEOUT` (seconds per call, default 300),
`AI_MAX_TOKENS` (default 8192), `AI_SCAN_BUDGET` (default 3600), `MAX_FINDINGS` (default 20000).

**Big scans:** files up to 50 MB and 20,000 findings. A 10,000-finding scan of 10 distinct
issues takes about 3-4 minutes with the lab model. The scan page shows 50 findings a page,
with search (title, host, CVE), a severity filter and To review / Approved / Already exist
filters; totals and Approve all always cover the whole scan. AI rules may use HTTP options
only on web ports.

## Rules: Suricata and Elastic

Each finding gets two rules:

- **Suricata** (`alert` only): approved rules are shipped over SSH to the lab's Suricata server.
- **Elastic** (Kibana custom query rule, KQL): matches that Suricata rule's alerts by
  `suricata.eve.alert.signature_id`. Approved Elastic rules are exported, never pushed: press
  **Elastic rules** on the scan page for an `.ndjson` file and import it in Kibana (Security,
  Rules, Import).

**Already scanned:** every file is uploaded and scanned. Afterwards, if all its findings were
scanned before (same host, port, protocol, CVEs and title; file name, order and layout do not
matter), the upload reply names the earlier scan in `already_scanned` and the scan page says
"Already scanned", with Open scan and Delete this copy. Its rules are merged, so nothing is
shipped twice. Before Start, View file shows the chosen file as plain text.

**Repeat findings** in a file that also has new ones are merged: their rules are stored as
duplicates of the originals, shown crossed out, and never shipped.

**Deleting a scan** removes its findings and rules. Shipped Suricata rules leave the server the
next time any rule ships. If a later scan merged into one of its rules, the oldest such copy
becomes a draft of its own.

The **About** page in the app explains the flow and has step-by-step tutorials.

## Tests

```sh
docker compose run --rm web pytest -q     # backend (Django, pytest)
./scripts/npm.sh run test                 # frontend (Vitest, Testing Library)
./scripts/npm.sh run typecheck
./scripts/npm.sh run lint
```

`scripts/npm.sh` runs npm inside a `node:22-alpine` container as your own user.

## Layout

```
backend/    Django project: settings/, accounts/ (email login), API under <app>/api/
frontend/   React 19 + TypeScript + MUI 7 (Vite). Crystalline theme in src/theme/
docker/     Dockerfiles and the nginx config (HTTPS, CSP, SPA fallback, API proxy)
scripts/    init-env, gen-dev-cert, npm (containerised), gen-icons
```

nginx is the only published service, bound to `127.0.0.1:8443`. It serves the built frontend and
proxies `/accounts/api/`, `/system/api/` and `/admin/` to Django.

## Design system

The UI follows the Bureau Veritas Crystalline design system (`ISSUE-redesign.md`):

- TypeScript port of the MUI theme, with the theme cookie renamed to `rulebridge_theme`.
- Dark mode is a cookie plus a blocking `<head>` script, so there is no flash on load.
- No webfonts, icon libraries or CSS frameworks. Icons are generated from the pack's SVGs
  (`python3 scripts/gen-icons.py`). The BV logos are used unmodified.
- `frontend/src/theme/tokens.reference.css` is the pack's token file. A test fails if the theme's
  colours drift from it.

## Security notes

- `results.json` is untrusted. Later milestones validate every field against a schema and never
  pass raw input to a shell, a rule or an AI prompt. The frontend renders such data as plain text
  only, and ESLint forbids `dangerouslySetInnerHTML`.
- Cookies are `__Host-` prefixed, Secure and HttpOnly. Writes need a CSRF token. Login is throttled.
- nginx sends a strict Content-Security-Policy (`script-src 'self'`). `style-src` allows inline
  styles only because MUI's Emotion injects `<style>` elements at runtime.
- ClamAV is not used. `results.json` is parsed in memory with a size cap and is never stored or
  served as a file.
- The dev certificate is self-signed and for lab use only.

## Roadmap

Done: schema and validator, templates, AI review and AI drafts with human approval, SSH deploy,
Elastic rules linked by SID, duplicate merging, scan deletion. Next: see `PLAN.md`; later a
coverage report and an end-to-end lab test.
