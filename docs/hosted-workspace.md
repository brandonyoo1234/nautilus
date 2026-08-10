# Hosted workspace architecture

The GitHub-free path uses a per-browser guest workspace cookie and private object storage. It does not put multiple users into a shared GitHub account.

## Current slice

1. `POST /api/guest?action=workspace` creates a random workspace ID and seals it in an HttpOnly cookie.
2. `POST /api/guest?action=upload` accepts a ZIP up to 4 MB and stores it as a private Vercel Blob under `guest-workspaces/<workspace-id>/`.
3. The UI exposes this as **Upload a project** and keeps GitHub as an optional sync path.

The upload endpoint reports `runner: pending` until `NAUTILUS_RUNNER_URL` is configured. The app must not present a stored ZIP as an executable coding workspace until a runner acknowledges it.

## Runner contract

The runner service should be an isolated, short-lived container system (for example, a serverless job platform). It receives a signed task envelope containing:

- workspace ID and blob pathname;
- task ID and plain-language instructions;
- provider adapter and a short-lived credential reference;
- resource limits and a deadline.

It downloads the private ZIP using a server-side Blob token, works in an ephemeral filesystem, and uploads a new immutable result artifact plus a manifest. It must never receive another workspace's files or a long-lived platform control token.

The app then moves the task through `queued → running → ready → accepted`; accepting a result replaces the workspace artifact atomically. GitHub integration can import/export that artifact later but is not required for the hosted path.

## Scale and safety requirements

- Queue tasks and enforce per-user concurrency and storage quotas.
- Use short-lived signed runner requests and idempotency keys.
- Keep provider secrets outside prompts, logs, and artifacts.
- Delete abandoned workspaces and expired artifacts on a scheduled retention job.
- Add malware/ZIP-bomb checks before extraction and cap extracted size/file count.
