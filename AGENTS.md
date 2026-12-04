# AGENTS.md — Skylinks Extension Repo

Agent-facing entry point for this repo. Read this first.

## This repo is the home for Skylinks browser tools and shared Artifacts

- **Chrome extension** lives in `extension/`. This is the **only** Skylinks Chrome extension. Add new browser tools here as a **module** (`extension/modules/<id>/`, see below); do not start or maintain a separate extension elsewhere.
- **Shared claude.ai Artifacts** live in `artifacts/`. See `artifacts/README.md`.
- **Read [PROTOCOLS.md](PROTOCOLS.md) before any change.** It covers git workflow (branch + PR, never push to `main`, destructive actions need typed approval), data rules (public repo: no secrets, card data, payroll or PII, synthetic samples only), live-system and ordering approvals, and the pre-done checklist.

Paths below are relative to `extension/` unless they start with `artifacts/`.

## What this is

Skylinks Tools is a Chrome MV3 browser extension used by Skylinks Golf pro-shop and admin staff. It adds report-generation and export buttons on top of vendor sites the shop already uses — Lightspeed/MerchantOS, Lightspeed Golf (Chronogolf), SelectPi (range-ball dispensing), Perfect Venue, Deputy, and Stripe — so staff can pull CSV reports and snapshots without leaving those sites.

## Stack

- **Manifest V3**, no build step — plain JS files, no bundler, no transpilation.
- **Per-site content scripts** under `content/`, injected on demand via `chrome.scripting.executeScript` from the popup (not declared statically in the manifest).
- **Shared modules** under `content/core/` (modal, API client, CSV, dates, pagination, table rendering, etc.) plus `content/utils.js`, all attached to a single global namespace, `window.SkylinksUtils`.
- One vendored library: `content/vendor/chart.umd.min.js` (Chart.js UMD build, used by the snapshot reports).
- No package.json, no npm scripts, no test framework. CI runs `scripts/check-repo.js` on every PR (plain Node, no install).

## Structure

```
manifest.json           # MV3 manifest: permissions, host_permissions, popup action
popup.html / popup.js   # Toolbar popup — builds itself from the module registry; matches the active tab to modules and lists their buttons
modules/
  registry.js           # SkylinksModules: shared coreFiles list, button colors, register()/matches()
  index.js              # The enabled module ids, in popup order. Adding a module = one line here
  <id>/module.js        # One descriptor per module: id, name, owner, hosts, tools, pages
  _template/            # Copy this to start a module (leading _ = not loaded, not checked)
content/
  utils.js              # Small shared helpers (escHtml, escCsv, makeLogger) — window.SkylinksUtils
  core/
    dates.js            # Date/timezone helpers — Pacific-time convention lives here (see Conventions)
    api.js               # apiClient() — fetch wrapper with auth strategies + retry
    csv.js               # Column-spec → CSV string / CSV section builders
    modal.js             # createModal() — the shared report UI overlay
    workflow.js           # runReport() — wires modal to validate→fetch→process→render
    paginate.js           # Offset / hasMore-style pagination helper
    table.js, download.js, copy.js, dom.js, theme.js, config.js, format.js, errors.js, preflight.js, log.js
  chronogolf.js          # Chronogolf: Import Customers + Export Tee Sheet tools
  merchantos.js           # Lightspeed/MerchantOS: Sales Lines Report
  snapshot_merchantos.js  # Lightspeed/MerchantOS: Daily Snapshot Report (uses chart.umd.min.js)
  selectpi.js             # SelectPi: Weekly Earnings Report
  snapshot_selectpi.js    # SelectPi: Daily Snapshot Report (uses chart.umd.min.js)
  perfectvenue.js         # Perfect Venue: Weekly Analytics Report
  deputy.js               # Deputy: Weekly Hours Report
  merchantos_customer_type_sync.js # Lightspeed/MerchantOS: Sync Customer Type (writes to Lightspeed; see PROTOCOLS.md section 3)
  stripe.js               # Stripe: Save Stripe Report (pastes CSV from the skylinks-stripe-app Stripe App; no API calls)
  tee_sheet_export.js     # Chronogolf tee sheet CSV export
  vendor/chart.umd.min.js # Vendored Chart.js
orders/                  # Pro Shop Orders — a full extension page (app.html/app.js/config.js), not a content script.
                         # Opened from the popup's "Pro Shop Orders" buttons; reads Lightspeed via executeScript({func}). See orders/README.md
icons/                   # Toolbar icons (16/24/32/48/128)
docs/                    # Vendor API references and walkthroughs (no real data)
docs/history/             # Old specs, plans and reviews (project history, not current guidance; may be out of date)
```

## Key entry points

- `manifest.json` — MV3 manifest; `host_permissions` lists every vendor domain this extension is allowed to run on. Module builders add the hosts and permissions their module needs, and list them under `pending` in `scripts/approved-permissions.json` (module and reason). Ian approves at the merge to `main`: the repo check fails on a pull request until he clears `pending`, which only he does.
- `modules/` — the module registry, and the one place tools are wired in. Each `modules/<id>/module.js` declares a module's hosts, tool buttons and pages; `modules/index.js` lists which load. `popup.js` renders from it and injects `SkylinksModules.coreFiles` + the tool's `files` via `chrome.scripting.executeScript`. There is no manifest-declared `content_scripts` block — everything is injected on click. `popup.js` itself should not need editing to add a tool.
- `content/utils.js` and `content/core/*.js` — the shared `window.SkylinksUtils` namespace every content script depends on.
- `docs/adding_a_new_tool.md` — the canonical, up-to-date walkthrough for adding a module (content script boilerplate, `module.js` descriptor, `manifest.json` host permission). Follow it exactly rather than improvising a new pattern.

## Development

There is no build step and no test framework for this app.

- **Install/build**: none — the extension runs directly from source files.
- **Load unpacked** (how staff/devs run it): open `chrome://extensions`, enable Developer mode, click "Load unpacked", select the `extension/` folder of this repo. Reload the extension after editing any file to pick up changes.
- **Check**: run `node scripts/check-repo.js` from the repo root (Node only, no install). CI runs the same script on every PR. It can't run the extension, so also verify changes manually by loading unpacked and exercising the relevant tool button on the real (or a sandbox) vendor site.

## Conventions & gotchas

- **Timezone handling: always use `Intl`, never `getTimezoneOffset()`.** The established convention lives in `content/core/dates.js` — see `pacificMidnightUTC` (`content/core/dates.js:37`) and `pacificHour` (`content/core/dates.js:74`), both of which use `Intl.DateTimeFormat` with `timeZone: 'America/Los_Angeles'` to get the correct Pacific offset year-round, including on DST transition days. Do not reintroduce `Date.prototype.getTimezoneOffset()` — it reflects the *browser's* local timezone, not Pacific, and breaks for any staff member not physically on Pacific time.
- **Log through `makeLogger`, never with bare `console.log`.** `makeLogger(prefix)` (in `content/utils.js`) writes to the console and to the stored diagnostic log (`content/core/log.js`) that staff copy from the popup's Diagnostics section. Log what happened (step, row numbers, counts, status codes), never data: no customer or employee names, records, emails, phone numbers, birthdates, card data or tokens, and no raw API responses. `log.js` redacts as a safety net, but don't rely on it. Use `log.error('what failed', err)` in catch blocks so failures land in the log. New extension pages load `content/utils.js` and `content/core/log.js` first.
- **Per-site isolation, shared core.** Each vendor gets its own `content/<vendor>.js` file; nothing vendor-specific belongs in `content/core/`. Shared behavior (modals, CSV, dates, API calls) goes in `content/core/*.js` and is consumed via `window.SkylinksUtils`, never re-implemented per tool.
- **Extension pages are the exception to the content-script pattern.** A tool that needs its own full page (currently only `orders/`) lives in its own folder, is listed in its module's `pages`, and is opened with `chrome.tabs.create(chrome.runtime.getURL(...))`. Use this only when a modal over the vendor site isn't enough.
- **No manifest-declared content scripts.** Scripts are injected imperatively by the popup (`coreFiles` + the matched tool's `files`), not via `manifest.json`'s `content_scripts`. If a new file needs to run, it must be in a module's `tools[].files`, not just in a folder.
- **New features are modules.** One folder per module under `modules/`, one descriptor, one line in `modules/index.js`, host permissions in the manifest. `node scripts/check-repo.js` validates all of it. Existing tools still live under `content/`; don't move them without asking Ian.
- **`docs/adding_a_new_tool.md` is the source of truth** for the modal/API-client/CSV/report pipeline pattern (`createModal`, `apiClient`, `runReport`) — follow its boilerplate rather than hand-rolling a new tool's structure.

## Token-efficient exploration

A `code-review-graph` MCP server is configured for this repo (`.mcp.json`). It's optional and needs `uv` installed, so it's fine if it isn't available on your machine. It's a local knowledge-graph tool for structural code navigation (semantic search, impact radius, caller/callee tracing, dead-code detection, execution-flow tracing). When it's connected and available, prefer it over raw Grep/Glob/Read for exploration, debugging, refactor-planning, and change-review tasks — it's typically faster and cheaper in tokens, and surfaces structural context (callers, dependents, test coverage) that plain file scanning won't. When it isn't available or doesn't cover what you need, fall back to normal Grep/Glob/Read without hesitation.

Four skills under `.claude/skills/` wrap this tool for common workflows (a fifth, `skylinks-spec`, writes specs; see Specs below):
- `debug-issue` — trace a bug via `semantic_search_nodes`, caller/callee tracing, and `detect_changes`.
- `explore-codebase` — get architecture/community overview before drilling into specifics.
- `refactor-safely` — preview renames and dead-code candidates before applying them.
- `review-changes` — risk-scored diff review plus impact radius and test-coverage checks.

## Specs (Skylinks Build Standard)

Every module and shared artifact has a `SPEC.md` beside its code: `extension/modules/<id>/SPEC.md` or `artifacts/<slug>/SPEC.md`. Start from [SPEC_TEMPLATE.md](SPEC_TEMPLATE.md). The spec says what the tool must do (R1, R2...), what it must never do, and how a person checks it works. Read it before changing a tool; change it first when behavior changes. Prototypes built in Claude chat keep their spec on the Claude Artifact Registry page until they graduate into this repo. Rules, risk tiers and graduation steps: [PROTOCOLS.md](PROTOCOLS.md) section 9. The `skylinks-spec` skill in `.claude/skills/` interviews the owner and writes the spec.

## Shared artifacts (`artifacts/`)

This repo also holds the team's shared claude.ai Artifacts, one folder per artifact at `artifacts/<slug>/`, each with `index.html`, `README.md` and `SPEC.md`. These pages are not loaded by the extension and are not injected by `popup.js`. Before building or updating an artifact, read `artifacts/README.md`. Its rules: the repo file is the source and the Artifact is published from that file; work on a `<initials>/<slug>-<change>` branch and open a PR; never commit secrets, card data, payroll or customer PII.

## For AI agents working here

Skylinks org instructions also apply. This repo's guidance is this file; `CLAUDE.md` just points here. Other agent tools (Gemini, Cursor, etc.) are no longer configured in this repo; use this file as the shared source. If you're working with someone who isn't a developer, follow [PROTOCOLS.md](PROTOCOLS.md) section 8.
