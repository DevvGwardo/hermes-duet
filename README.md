<p align="center">
  <img src="docs/brand/banner.png" alt="Hermes Duet: a proactive phone assistant for your Hermes agent" width="100%">
</p>

<p align="center">
  <b>Hand work to your <a href="https://github.com/NousResearch/hermes-agent">Hermes agent</a> by message. It works on your machine, asks before anything sensitive, sends you a morning brief, and pings your phone when something needs you.</b>
</p>

<p align="center">
  <a href="https://devvgwardo.github.io/hermes-duet/"><img alt="Project site" src="https://img.shields.io/badge/site-live-ffd700?style=flat-square&labelColor=111111"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-ffd700?style=flat-square&labelColor=111111"></a>
  <img alt="Bun" src="https://img.shields.io/badge/runtime-Bun-f3eee3?style=flat-square&labelColor=111111">
  <img alt="PWA" src="https://img.shields.io/badge/app-PWA-ffbf00?style=flat-square&labelColor=111111">
  <img alt="Hermes" src="https://img.shields.io/badge/brain-Hermes%20agent-cd853f?style=flat-square&labelColor=111111">
</p>

> Unofficial community project, not affiliated with Nous Research or Anthropic. Inspired by Anthropic's Claude Duet;
> the mascot art comes from NousResearch/hermes-agent (MIT). See [NOTICE.md](NOTICE.md).

## What it does

<!-- AI-generated feature illustration, not a captured app screen. -->
<p align="center">
  <img src="docs/brand/what-it-does.png" alt="Hermes Duet's six main features: one conversation for chat, tools, and cards; morning briefs, optional check-ins, and web push; sensitive-action approval cards; background tasks in separate Hermes sessions; steer or stop live work; and recovery prompts after a gateway restart. Approval cards guide the agent; they are not a security sandbox." width="100%">
</p>

View the [full-size infographic](docs/brand/what-it-does.png), or expand the details below.

- **One thread** — chat, tool activity, and cards live in a single conversation with dedicated **Tasks** and **Make** tabs.
- **Comes to you** — morning briefs, optional check-ins, and web push with quiet-hour suppression.
- **Asks before it acts** — structured approval cards for messages, payments, deletions, and posts. Outbound text is scanned for secrets on-device.
- **Background tasks** — bigger jobs run in their own Hermes session while you keep chatting.
- **Steer or stop** — send a message mid-run to redirect, or tap Stop to interrupt.
- **Survives restarts** — gateway restarts are recovered automatically; hung runs are timed out.
- **Voice and camera** — record a memo (transcribed locally via whisper.cpp), snap a photo, or attach a PDF.
- **Channels** — topic threads (`#taxes`, `#home`) with shared memory and full-text search (⌘K).
- **Payment cards** — single-use virtual cards via Privacy.com, Stripe Issuing, or Revolut, capped to the approved total.
- **Event-driven triggers** — webhooks, file-drop watchers, and meeting-prep cards.
- **Interactive deliverables** — agent-built HTML gets a `Duet.sendAction()` bridge; standing pages auto-refresh daily.
- **Login autofill** — 1Password or Bitwarden CLI fills credentials in the live browser pane.

<details>
<summary>Detailed behavior notes</summary>

- **Notifications.** Quiet-hour pushes are batched into a "While you were away" message. Approvals always push. The service worker manages banner lifecycle on iOS and Android.
- **Approval gate.** Each card shows action, destination, and every recipient. Secrets block the card until redacted; IBANs are flagged. Always refused: bank/wire transfers, securities/crypto trading, password/2FA changes, and account creation.
- **Spending.** `request_payment` enforces a per-transaction ceiling, requires an itemized receipt that adds up, and issues a single-use card valid for one hour on the original merchant host. Card numbers never reach the model, database, or logs.
- **Recovery.** A morning brief that fails leaves a "Run it now / Skip today" card. A chat turn that fails leaves a "Try again?" card with context. Runs silent for 45 minutes are stopped automatically (configurable via `DUET_RUN_TIMEOUT_MS`).
- **Standing pages.** Rebuilt 30 minutes before each brief. Changes are summarized in the brief and shown with a Compare slider in Make.
- **Routines.** User-defined recurring tasks (daily, weekly, or interval) that run as background tasks and post handover cards.

</details>

<p align="center"><img src="docs/brand/phones.png" alt="Morning brief, approval card and tasks on a phone" width="100%"></p>
<p align="center"><img src="docs/brand/desktop.png" alt="Desktop layout with sidebar, thread and context rail" width="100%"></p>

## Architecture

<p align="center"><img src="docs/brand/flow.png" alt="Phone to Duet server to Hermes agent to MCP tools" width="100%"></p>

**Duet server** (Bun + SQLite, no framework) serves the PWA and maintains the conversation state. It drives Hermes through background runs (`POST /v1/runs`, SSE events, `/steer`, `/stop`).

**Lanes** — each Hermes session is a lane running one turn at a time. Your thread is one lane; each background task and check-in gets its own.

**MCP tools** — Hermes spawns `server/mcp-shim.ts` as the `duet` MCP server. The shim forwards tool calls to Duet's loopback-only internal API:

| Tool | Purpose |
|---|---|
| `request_approval` | Structured approve/reject card with optional editable draft |
| `request_payment` | Itemized payment card with virtual-card issuance |
| `ask` | Tappable question with 2–4 answers |
| `withdraw_card` | Retract an approval or question settled in chat |
| `post_brief` | Morning brief with ranked decisions and a Watching list |
| `post_card` | Checklist, metrics, or note (updatable in place) |
| `deliver_file` | Hand over a doc, sheet, deck, or dashboard |
| `save_page` | Promote a deliverable to an auto-refreshing standing page |
| `save_routine` / `remove_routine` | Manage recurring background tasks |
| `start_task` / `update_task` | Launch and track background work |
| `notify` | Push notification with quiet-hour awareness |

## Quick start

### Prerequisites

- [**Bun**](https://bun.sh) ≥ 1.4.2 (lockfile v2)
- A running [**Hermes agent**](https://github.com/NousResearch/hermes-agent) gateway with `API_SERVER_ENABLED=true`
- macOS for launchd and native connectors — see [docs/DEPLOY.md](docs/DEPLOY.md) for Linux, Windows, and Docker

### Install

```sh
git clone https://github.com/DevvGwardo/hermes-duet && cd hermes-duet
bun install && bun run build
bin/hermes-duet install            # launchd service on 127.0.0.1:7456
ln -sf "$PWD/bin/hermes-duet" ~/.local/bin/hermes-duet
```

Register the MCP tools in `~/.hermes/config.yaml`:

```yaml
mcp_servers:
  duet:
    command: /absolute/path/to/bun
    args: ["/absolute/path/to/hermes-duet/server/mcp-shim.ts"]
    tools: {}        # use {} here; `tools: all` breaks Hermes's MCP loader
```

Then open http://127.0.0.1:7456, run `hermes-duet pair`, and enter the code. Run `hermes-duet doctor` to verify everything.

> **Already installed?** See [docs/DEPLOY.md → Upgrades](docs/DEPLOY.md#upgrades) for update instructions.

### Phone access

Expose the server privately via [Tailscale](https://tailscale.com) (HTTPS required for PWA install and push):

```sh
tailscale serve --bg --https=8443 http://127.0.0.1:7456
echo "DUET_PUBLIC_URL=https://<your-host>.<your-tailnet>.ts.net:8443" >> .env && hermes-duet restart
```

1. Open the URL on your phone (Tailscale connected).
2. Share → **Add to Home Screen** → open from the Home Screen.
3. Run `hermes-duet pair` on the host and enter the code.
4. Settings → Notifications → **Turn on**.

### Always-on host

The server must be awake for briefs, check-ins, triggers, and background tasks. A Linux mini-PC, NAS, or VPS is recommended — see [docs/DEPLOY.md → Always-on host](docs/DEPLOY.md#always-on-host) for systemd, Docker, backups, and honest limits.

### Context sources

Copy [`context.example.md`](context.example.md) to `context.local.md` (gitignored) and list your data sources. Duet includes them in every turn and the morning brief gathers from them.

### Demo mode

Try the UI without Hermes:

```sh
bun scripts/demo.ts --reset     # throwaway instance on :7466
bun scripts/demo.ts pair        # pairing code for it
```

## Configuration

All settings are optional. Put them in `.env` — see [`.env.example`](.env.example) for the full list.

| Variable | Default | Description |
|---|---|---|
| `DUET_PUBLIC_URL` | — | HTTPS address for phone access; required for iOS push |
| `DUET_PORT` / `DUET_INTERNAL_PORT` | `7456` / `7457` | App port and loopback-only internal API port |
| `DUET_HERMES_URL` | `http://127.0.0.1:8642` | Hermes gateway address |
| `DUET_GATEWAY_KEYS` | — | JSON map of gateway URL/origin to its own API key; credentials are never shared across origins |
| `DUET_HERMES_KEY` | from `~/.hermes/.env` | Hermes API key |
| `DUET_USER_NAME` | — | How the agent addresses you |
| `DUET_CONTEXT_FILE` | `./context.local.md` | Shared context sources file |
| `DUET_MAX_BACKGROUND` | `2` | Concurrent background task limit |
| `DUET_MAX_TRANSACTION_LIMIT` | `500` | Per-transaction dollar cap (`_CENTS` for exact) |
| `DUET_CARD_PROVIDER` / `_KEY` | `privacy` | Virtual-card provider: `privacy`, `stripe`, `revolut`, `generic` |
| `DUET_CHROME_BIN` | auto-probed | Chromium binary for the live browser pane |
| `DUET_STT_URL` / `DUET_STT_CMD` | whisper.cpp | Speech-to-text for voice memos |
| `DUET_TTS_URL` / `DUET_TTS_CMD` | `say` (macOS) | Text-to-speech for briefs |
| `DUET_WATCH_DIR` | `~/Downloads` | Folder trigger path |
| `DUET_OP_CMD` / `DUET_BW_CMD` | 1Password / Bitwarden | Login autofill commands |

The complete environment reference, including speech, Chrome, and container settings, is in [docs/DEPLOY.md → Environment](docs/DEPLOY.md#environment). Brief time, check-ins, and quiet hours are configured in the app.

### Live browser

The globe button opens the Chrome instance the agent is driving — a live low-bandwidth view with your own taps and typing. It exists for clearing human checks (logins, CAPTCHAs, consent dialogs) from your phone. Duet launches Chrome on a dedicated profile with remote debugging; it never attaches to your everyday browser.

## Security

Hermes Duet controls an agent that can run commands on your machine. **Treat the URL like a shell.**

| Layer | Protection |
|---|---|
| **Network** | Binds to `127.0.0.1` by default. Use Tailscale (tailnet-only) or real auth — never a public tunnel with pairing alone. |
| **Pairing** | Single-use code, 10-minute expiry, rate-limited wrong guesses. HttpOnly + SameSite cookie; only the hash is stored. |
| **Internal API** | Loopback-only bearer token; proxied requests refused. |
| **Deliverables** | `CSP: sandbox`; secret-looking paths rejected; postMessage bridge is one-way into a validator. |
| **Spending** | Per-transaction ceiling, receipt must add up, single-use card capped at the approved total for one hour. Card numbers never reach the model, database, or logs. |
| **Uploads** | Server-generated names, `0600` permissions (NTFS ACLs on Windows), fixed MIME allowlist, 25 MB cap, `nosniff` + sandbox CSP. |
| **Webhooks** | Unguessable token URL, rate-limited, payload becomes a chat turn — never executed. |
| **Data** | `data/` (thread, tokens, keys, uploads) and `.env` are gitignored. |

> **Approvals are an instruction, not a sandbox.** The approval gate is a tool the model is told to use. For hard guarantees, also enable Hermes's own `approvals.mode` — its prompts appear as Duet cards too.

## Development

```sh
bun run dev:server     # API with --watch on :7456
bun run dev:web        # Vite on :5476, proxied to the API
bun run typecheck      # TypeScript check
bun test               # unit tests (no Hermes needed)
bun run demo           # demo instance on :7466
bun run brand          # regenerate docs/brand/*.png (needs Playwright browsers)
bun run smoke          # live e2e checks against real Hermes
```

> The smoke tests spend real model turns and write items into your thread.

## Contributing

Pull requests welcome — see [**CONTRIBUTING.md**](CONTRIBUTING.md) for the full guide. The short version:

1. **Fork → branch → PR** to `main`. CI must pass.
2. **Conventional commits:** `fix:`, `feat:`, `docs:`, `ci:`, `build(deps):`, etc.
3. **Tests** for behavior changes (`bun test`); types must check (`bun run typecheck`).
4. **Docs follow code** — a behavior change and its doc update belong in the same PR.
5. **Three-places rule** — new env vars must land in `.env.example`, the README config table, and `docs/DEPLOY.md` in the same PR.

Security vulnerabilities → [**report privately**](https://github.com/DevvGwardo/hermes-duet/security/advisories/new), not as a public PR.

## Credits

- Mascot art: the Nous girl from [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent) (MIT).
- Built on the Hermes agent's API server and MCP support.
- Product idea: Anthropic's [Claude Duet](https://claude.com/resources/articles/claude-duet).

[MIT](LICENSE) © DevvGwardo. Third-party notices: [NOTICE.md](NOTICE.md).
