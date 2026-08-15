# Nautilus

### Code from your phone—even when your computer is off.

Nautilus is a phone-first control surface for coding agents. Pick a GitHub repository, describe the change in plain English, review the generated patch, and publish it as a draft pull request. The laptop is optional: cloud runs work from the latest pushed commit, so a Mac can be closed, asleep, or left at home.

**Live demo:** [nautilus-zeta-steel.vercel.app](https://nautilus-zeta-steel.vercel.app) · **Repository:** [github.com/brandonyoo1234/nautilus](https://github.com/brandonyoo1234/nautilus)

> Nautilus is an alpha portfolio project, not a production security-audited service. It is intentionally review-first and never writes directly to a default branch.

## What it can do today

| Mode | Computer off? | Best for | Credential model |
| --- | --- | --- | --- |
| Cloud workspace | Yes | A pushed GitHub project | Your provider API key, stored as a repository secret |
| Claude Code web handoff | Yes | People with Claude Pro/Max | Official Anthropic web session; Nautilus does not proxy subscription credentials |
| Local companion | No | Private files and unpushed work | Your already-authorized local Claude Code, Codex CLI, or another coding CLI |

The cloud path is deliberately simple: **Connect → Ask → Review → Accept update**. Technical details such as branches, workflow runs, and patch hashes stay available for developers without being required for a first run.

## Why this project exists

Coding agents are useful while a laptop is open, but travel, battery life, and slow builds create an awkward dependency. Nautilus separates the phone interface from execution and treats Git as the portable source of truth. That led to an important feasibility boundary: a fully powered-off computer cannot run a local agent, so off-device work must run in a cloud worker or in an official provider-hosted session.

## Architecture

```text
Phone browser / PWA
        │ HTTPS + signed session
        ▼
Vercel API ─────── GitHub OAuth + repository workflows
        │                          │
        │                    GitHub Actions runner
        │                          ├─ read-only generation
        │                          └─ separately approved publication
        ▼
Frozen patch + status events ───► mobile review
```

The generation job receives a pushed repository snapshot and a user prompt. It cannot push. The review artifact is SHA-256 verified and expires after three days. Only an explicit acceptance can dispatch publication, which may create a `nautilus/*` branch and draft review; it cannot merge, deploy, or modify the default branch.

## Security decisions

- GitHub OAuth sessions are encrypted server-side; provider keys remain in the user’s repository Actions secrets.
- Model credentials are never placed in prompts, logs, patches, or the phone URL.
- The generation workflow has read-only repository access and publication is a separate no-model-key workflow.
- Requests have size limits and strict task-state transitions; the app ships CSP, HSTS, and anti-framing headers.
- The product does not ask for Claude browser cookies, passwords, or subscription tokens. Claude subscription users are handed off to Anthropic’s official Claude Code web experience.

## Run it locally

```bash
npm install
npm run dev
```

Before enabling live mode, configure the Vercel API with `NAUTILUS_SESSION_SECRET`, `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, `NAUTILUS_APP_URL`, and `GITHUB_OAUTH_CALLBACK_URL`. The repository workflows and provider secret are installed from the workspace setup flow. The backwards-compatible owner pairing flow is documented in [docs/live-alpha.md](docs/live-alpha.md).

Useful checks:

```bash
npm run check       # lint, API typecheck, production build
npm audit --audit-level=high
```

## A two-minute demo

1. Open the live demo on a phone or narrow browser window.
2. Connect a test GitHub repository and choose a provider.
3. Ask for a small, reversible change such as “add a health-check endpoint and tests.”
4. Watch the run status, inspect the changed files and frozen patch, then choose **Accept update**.
5. Open the resulting draft review in GitHub. The default branch remains untouched.

For a Claude Pro/Max user, choose **Use Claude subscription** to open the prompt in Anthropic’s official Claude Code web flow. That session is subscription-backed and can run while the computer is off, but it is managed by Anthropic rather than Nautilus’s native queue.

## Project documentation

- [Product case study](docs/portfolio-case-study.md) — problem framing, decisions, tradeoffs, and future work.
- [Architecture](docs/architecture.md) — feasibility boundary and production direction.
- [Cloud-first multi-user design](docs/cloud-first-multi-user.md) — OAuth and workspace model.
- [Live alpha guide](docs/live-alpha.md) — environment variables, workflows, and API contracts.
- [Privacy](public/privacy.html) · [Terms](public/terms.html) · [Security](public/security.html)

## What I built

- Designed a review-first workflow that makes a powered-off laptop a non-blocking dependency.
- Built a responsive PWA and protected API with GitHub OAuth, per-workspace configuration, and clear novice-friendly states.
- Split code generation from publication so model access and write access are independently scoped.
- Added immutable patch verification, strict task transitions, request limits, security headers, and honest provider boundaries.
- Documented the tradeoff between cloud execution, local subscription access, reliability, and user safety.

## License

No open-source license has been selected yet. Until one is added, treat this repository as “all rights reserved.”
