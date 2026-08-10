# Nautilus

Nautilus lets people ask for a code change from a phone while their computer is off. It works from the latest code already pushed to GitHub, prepares the change in GitHub Actions, shows the frozen patch for review, and only sends it back to GitHub after **Accept update**.

The main interface deliberately uses four plain-language steps:

1. Connect code
2. Ask
3. Review
4. Accept update

Git branches, workflow runs, patch hashes, and draft pull requests remain available under **Technical details**, but they are not required to use the product.

## Current status

This repository contains a cloud-first multi-user alpha plus a backwards-compatible owner pairing flow and an explicit demo mode.

The deployed multi-user path uses GitHub OAuth, encrypted sessions, per-user repository workspaces, and per-workspace provider secrets. The current execution engine is GitHub Actions; a durable database and additional provider adapters are still future production hardening.

The first multi-user slice is now scaffolded behind these production variables:

```dotenv
NAUTILUS_SESSION_SECRET=<long random server secret>
GITHUB_OAUTH_CLIENT_ID=<GitHub OAuth app client id>
GITHUB_OAUTH_CLIENT_SECRET=<GitHub OAuth app client secret>
NAUTILUS_APP_URL=https://your-deployment.example
GITHUB_OAUTH_CALLBACK_URL=https://your-deployment.example/api/auth-github-callback
```

Once configured, **Connect a workspace** signs a person in with GitHub, lists their repositories, lets them choose one, installs the Nautilus workflows with one click, and securely saves their own provider key into that repository's encrypted Actions secrets. Task requests then use that signed-in workspace rather than the owner account.

- The React PWA and protected Vercel API are implemented.
- The cloud worker is split into pinned GitHub Actions workflows and can run Codex, Claude Code, or any provider exposing an OpenAI-compatible Responses API with the selected user's repository secret. Paid ChatGPT/Codex or Claude subscriptions are not automatically portable API credentials; Nautilus does not request passwords, browser cookies, or session tokens.
- GitHub-free hosted workspaces now have a private ZIP upload foundation using an HttpOnly workspace cookie and private Blob storage. The isolated runner/queue is intentionally gated until `NAUTILUS_RUNNER_URL` is configured.
- The generation worker has read-only repository access and cannot push.
- Review output is frozen into a three-day, SHA-256-verified patch artifact.
- Accepting dispatches a separate publication worker with no model key.
- Publication can only create `nautilus/*` and a draft GitHub review; it never changes the default branch or merges.
- A bearer pairing code replaces account creation for the owner alpha.

External configuration is still required before live mode can run: a private GitHub repository, a repository-scoped GitHub control token, an OpenAI project API key stored as an Actions secret, and a Vercel deployment. Without those, the app stays visibly unpaired and offers the safe demo.

## Local development

```bash
npm install
npm run dev
```

Full verification:

```bash
npm run check
npm audit --audit-level=high
```

`npm run check` runs frontend linting, API typechecking, and a production build.

## Live owner-alpha configuration

Set these server-side variables in Vercel. Never prefix them with `VITE_`.

```dotenv
NAUTILUS_ACCESS_TOKEN=<long random pairing token>
GITHUB_CONTROL_TOKEN=<fine-grained token for one repository>
NAUTILUS_REPOSITORY=owner/repository
NAUTILUS_GENERATE_WORKFLOW=nautilus-generate.yml
NAUTILUS_PUBLISH_WORKFLOW=nautilus-publish.yml
```

Add this repository Actions secret:

```text
OPENAI_API_KEY
```

The OpenAI key is only available to the read-only generation action. It is not sent to Nautilus, the phone, the artifact, or the publication worker.

Pair a device by pasting `NAUTILUS_ACCESS_TOKEN` in the app or opening this once:

```text
https://your-deployment.example/#pair=<NAUTILUS_ACCESS_TOKEN>
```

The URL fragment is saved locally and removed from the visible URL before the app verifies the connected project.

## Important boundary

The powered-off Mac is not remotely controlled. GitHub and GitHub Actions are the always-on computer. Nautilus can only see committed and pushed code; unsaved files, local databases, and unpushed changes remain unavailable until synced.

See [the live alpha guide](docs/live-alpha.md) for setup, API contracts, artifact verification, security boundaries, testing, and the planned GitHub App migration. See [the broader architecture](docs/architecture.md) for the production direction.
For the deployed GitHub sign-in setup, follow [github-oauth-setup.md](docs/github-oauth-setup.md).
