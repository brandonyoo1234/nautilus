# Nautilus owner alpha

This document describes the implemented personal alpha. It is a single-owner, single-repository system intended to prove the complete phone-to-cloud-to-pull-request flow while the owner's computer is off.

It is not the proposed multi-user production architecture. Access is paired with one bearer token, Vercel functions hold one repository-scoped GitHub control token, and GitHub Actions supplies the cloud workers, job history, logs, and review artifacts.

## What the alpha does

1. The owner pairs a phone or browser with a long random bearer token.
2. The Vercel API resolves the connected repository's current default-branch commit.
3. The API dispatches the read-only `nautilus-generate.yml` workflow at that immutable base SHA.
4. Codex edits a fresh GitHub-hosted workspace and the workflow freezes the result as a patch artifact. It cannot push.
5. The API downloads and verifies that artifact, and the phone displays the summary, checks, and patch.
6. When the owner accepts the exact reviewed patch, the API dispatches `nautilus-publish.yml` with its base SHA and patch SHA-256.
7. A separate GitHub-hosted job, with no model key, verifies and applies the frozen patch, pushes only `nautilus/<task-id>`, and opens a draft pull request.

The default branch is never written or merged by Nautilus. GitHub remains the source of repository data and final review.

```text
Phone / installed PWA
        |
        | Authorization: Bearer <pairing token>
        v
Vercel functions in api/
        |
        | repository-scoped GitHub control token
        v
GitHub Actions generate workflow
        |
        | nautilus.patch + manifest.json + report.json
        v
GitHub Actions artifact (retained for 3 days)
        |
        | owner accepts the verified patch hash
        v
GitHub Actions publish workflow
        |
        v
nautilus/<task-id> + draft pull request
```

Once a workflow is dispatched, execution is entirely in GitHub's cloud. The Mac can be asleep, closed, or powered off. Only committed and pushed GitHub content is available; local-only or uncommitted work is not.

## Local Claude subscription companion

The owner alpha also supports an opt-in desktop companion. Install Claude Code and sign in on the Mac, clone the connected repository, then run `companion/nautilus-companion.mjs` with the deployment URL, pairing token, and repository path. The companion polls a queue stored in the connected repository, runs Claude Code locally, and reports completion. It never uploads Claude cookies, passwords, or undocumented session tokens. The Mac must remain awake for these tasks; the cloud/API-key path is the powered-off option. Accepting a companion result sends an explicit push command back to the companion.

## Implemented files

The live alpha is split across these files:

- `.github/workflows/nautilus-generate.yml` runs Codex without repository write permission and creates the frozen review artifact.
- `.github/workflows/nautilus-publish.yml` downloads an approved artifact on a fresh worker, applies it, pushes a task branch, and opens a draft PR.
- `api/session.ts` confirms that a pairing token is valid and reports the fixed repository.
- `api/tasks.ts` lists GitHub workflow runs or dispatches a generation run.
- `api/task.ts` resolves one task and, once ready, downloads and verifies its review artifact.
- `api/accept.ts` verifies the same artifact again and dispatches publication.
- `api/_shared.ts` contains bearer verification, GitHub API access, task-state reconstruction, artifact verification, patch parsing, and dispatch logic.
- `api/_types.ts` contains the minimal Vercel request and response types.
- `src/App.tsx` stores the paired token locally, calls the API, polls task state, renders patches, and asks before publication.
- `vercel.json` configures the Vite deployment and security/cache headers.

There is deliberately no application database or custom worker service. Recent GitHub workflow runs and pull requests are the alpha's task store.

## Environment variables and secrets

### Vercel environment

Configure these as server-side Vercel environment variables. None may use a `VITE_` prefix.

```dotenv
# Long random bearer token used to pair the owner's devices.
NAUTILUS_ACCESS_TOKEN=

# Fine-grained token restricted to the single repository below.
GITHUB_CONTROL_TOKEN=

# Exactly one repository in owner/name form.
NAUTILUS_REPOSITORY=owner/repository

# Workflow filenames. These defaults are used if omitted.
NAUTILUS_GENERATE_WORKFLOW=nautilus-generate.yml
NAUTILUS_PUBLISH_WORKFLOW=nautilus-publish.yml
```

Generate the pairing secret with at least 256 bits of entropy, for example:

```bash
openssl rand -hex 32
```

The fine-grained `GITHUB_CONTROL_TOKEN` must be restricted to `NAUTILUS_REPOSITORY`. The current API needs:

- Metadata: read, granted automatically by GitHub.
- Contents: read, to read repository metadata and resolve the default-branch commit.
- Actions: read and write, to list, inspect, download, and dispatch workflow runs.
- Pull requests: read, to find the draft PR created by the publish workflow.

The Vercel API does not currently write repository contents or pull requests with this token. Do not use a classic PAT and do not grant administration, secrets, environments, deployments, packages, or organization permissions.

Use separate credentials and a separate test repository for preview deployments. Production credentials should be configured only for the production Vercel environment.

### GitHub Actions secret

The connected repository must contain this repository Actions secret:

```text
OPENAI_API_KEY
```

It is passed only to the pinned `openai/codex-action` step in the generation job. It is not stored in Vercel, sent to the browser, placed in the patch artifact, or present in the publication job. Use a dedicated OpenAI project key with conservative project budgets and rate limits.

## Pairing and API protection

Every API handler calls `requireOwner`. The client sends:

```http
Authorization: Bearer <NAUTILUS_ACCESS_TOKEN>
```

The API SHA-256 hashes the configured and supplied values and compares the fixed-length hashes with `timingSafeEqual`. Missing configuration returns `503`, and an invalid pairing token returns `401`.

A device can be paired in either of two ways:

- Paste the token into the Pair device dialog.
- Open `https://<deployment>/#pair=<token>` once.

The URL fragment is not sent to Vercel. The frontend copies its value to browser local storage under `nautilus-access-token`, immediately removes the fragment from the visible URL, and verifies it with `GET /api/session` before showing Connected.

Unpair device removes the local copy. Rotating `NAUTILUS_ACCESS_TOKEN` in Vercel revokes every previously paired device.

This is owner-alpha protection, not user authentication. Anyone who obtains the bearer token can start and accept tasks. Local storage is readable by scripts running in the Nautilus origin, so strong XSS prevention and a trusted device are required.

## API contract

All API responses are JSON with `Cache-Control: no-store`.

### Verify pairing

```http
GET /api/session
Authorization: Bearer <token>
```

Successful response:

```json
{
  "connected": true,
  "project": "repository",
  "repository": "owner/repository"
}
```

### List tasks

```http
GET /api/tasks
Authorization: Bearer <token>
```

The API fetches the latest 50 `workflow_dispatch` runs from both configured workflows and joins them by the 12-character task ID embedded in their display titles.

### Create a task

```http
POST /api/tasks
Authorization: Bearer <token>
Content-Type: application/json

{
  "title": "Fix the mobile checkout",
  "instructions": "Stop the sticky checkout action covering content on small screens.",
  "success": "The action remains visible at 390px wide.",
  "avoid": "Do not change the desktop layout."
}
```

Input limits are enforced before dispatch:

- Title: normalized to one line and limited to 80 characters.
- Instructions: 6,000 characters.
- Success criteria: 2,000 characters.
- Avoidance notes: 2,000 characters.
- Task ID: six random bytes encoded as 12 lowercase hexadecimal characters.

The API resolves the repository's current default branch and exact 40-character commit SHA, then dispatches `nautilus-generate.yml` with:

```json
{
  "task_id": "12-hex-character-id",
  "title": "normalized title",
  "task": "assembled task brief",
  "base_sha": "40-character commit SHA"
}
```

The dispatch response supplies the GitHub workflow-run ID and URL, which are returned to the client. The workflow run name is `nautilus:<task-id>:<title>`.

### Read one task and its review

```http
GET /api/task?id=<task-id>
Authorization: Bearer <token>
```

While generation is running, this returns status only. After a successful generation, it downloads and verifies the artifact, parses the patch into files, and returns the report and technical identifiers.

### Accept an update

```http
POST /api/accept
Authorization: Bearer <token>
Content-Type: application/json

{
  "id": "12-hex-character-id"
}
```

The API refuses acceptance until generation completed successfully. It downloads and verifies the artifact again, then dispatches `nautilus-publish.yml` with:

```json
{
  "task_id": "12-hex-character-id",
  "title": "task title",
  "generation_run_id": "GitHub generation run ID",
  "artifact_id": "GitHub artifact ID",
  "base_sha": "approved base SHA",
  "patch_sha256": "approved patch SHA-256"
}
```

The current publish workflow locates the artifact by `generation_run_id` and the unique name `nautilus-<task-id>`. `artifact_id` is retained in the API's technical record and dispatch contract but is not used as the download selector inside the workflow.

## Polling and task-state mapping

In connected mode, the frontend requests `GET /api/tasks` every five seconds. If a task detail is open, it also requests `GET /api/task?id=<id>` on the same interval. A failed poll leaves the existing UI state in place and tries again at the next interval.

The API reconstructs state from GitHub rather than persisting it:

| GitHub state | Nautilus state |
| --- | --- |
| Generate status is `queued`, `requested`, `waiting`, or `pending` | `queued` |
| Generate is otherwise not completed | `working` |
| Generate completed unsuccessfully | `failed` |
| Generate completed successfully and no publish run exists | `ready` |
| Publish exists and is not completed | `working` |
| Publish completed unsuccessfully | `failed` |
| Publish completed successfully and matching PR exists | `accepted` |
| Publish completed successfully but PR is not visible yet | `working` while polling continues |

Generation runs use `nautilus:<task-id>:<title>`. Publication runs use `nautilus-publish:<task-id>:<title>`. The task ID must match `^[a-f0-9]{12}$`; malformed or unrelated runs are ignored.

Only the newest 50 runs of each workflow are queried. Older tasks eventually disappear from this alpha UI even though their GitHub history remains available.

## Generation workflow

`.github/workflows/nautilus-generate.yml` is manually dispatched and has only:

```yaml
permissions:
  contents: read
```

The workflow uses a dedicated concurrency group per task, disables cancellation of an in-progress duplicate, and has a 20-minute timeout.

Its dependencies are pinned to immutable commits:

- `actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09` (`v5`)
- `openai/codex-action@52fe01ec70a42f454c9d2ebd47598f9fd6893d56` (`v1`)
- `actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02` (`v4`)

The job:

1. Checks out the exact `base_sha` with `persist-credentials: false`.
2. Runs `npm ci --ignore-scripts` when `package-lock.json` exists.
3. Writes the task and fixed safety instructions to `.nautilus-task.md`.
4. Invokes Codex with `gpt-5.6-sol`, medium effort, `workspace-write`, `drop-sudo`, `--ephemeral`, and `--ignore-user-config`.
5. Removes temporary prompt/result files before calculating the repository diff.
6. Enforces the edit boundary.
7. Runs `npm run lint` and `npm run build` when those scripts exist.
8. Freezes and uploads the exact patch and report.

The generation boundary rejects:

- No-change runs.
- More than 100 changed files.
- `.github`, `.git`, or `.codex` paths.
- `.env` files.
- `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, or `.gitmodules`.
- Binary diffs.
- Symbolic links represented by Git mode `120000`.
- Git whitespace errors.
- Patches larger than 2,000,000 bytes.

The prompt also forbids authentication, deployment, workflow, lockfile, environment-file, network, publish, and push changes. The mechanical post-run checks are the enforcement boundary; prompt text alone is not treated as a security control.

## Frozen artifact contract

The artifact is named:

```text
nautilus-<task-id>
```

It is retained for three days and contains exactly these root files:

```text
nautilus.patch
manifest.json
report.json
```

### `nautilus.patch`

The workflow creates it from the untouched base checkout with:

```bash
git diff --binary --no-ext-diff --full-index > "$RUNNER_TEMP/nautilus.patch"
shasum -a 256 "$RUNNER_TEMP/nautilus.patch"
```

Although `--binary` ensures a complete Git patch format, the current boundary rejects binary file changes before freezing it.

### `manifest.json`

```json
{
  "version": 1,
  "taskId": "12-hex-character-id",
  "title": "task title",
  "baseSha": "40-character base commit",
  "patchSha256": "SHA-256 of the exact nautilus.patch bytes"
}
```

### `report.json`

```json
{
  "summary": "Codex's final response",
  "checks": [
    {
      "name": "Project checks",
      "status": "passed"
    }
  ]
}
```

`Project checks: passed` means every configured workflow step reached the freeze stage. Today, the explicit post-agent project checks are only `lint` and `build` scripts when present; this label does not prove that a separate test suite ran.

## Artifact download and verification

The Vercel API locates the review with:

```text
GET /repos/{owner}/{repo}/actions/runs/{generation_run_id}/artifacts
    ?name=nautilus-{task_id}&per_page=10
```

It chooses a non-expired artifact and downloads it with redirects enabled:

```text
GET /repos/{owner}/{repo}/actions/artifacts/{artifact_id}/zip
```

Verification is fail-closed:

1. If GitHub supplies an artifact digest in `sha256:<hex>` form, compute SHA-256 over the downloaded ZIP bytes and require equality.
2. Unzip in memory with `fflate`; malformed archives fail.
3. Require `nautilus.patch`, `manifest.json`, and `report.json`.
4. Reject patch data over 2,000,000 bytes.
5. Parse both JSON files; malformed JSON fails.
6. Compute SHA-256 over the exact uncompressed patch bytes.
7. Require manifest version `1`, the requested task ID, a valid 40-character lowercase hexadecimal base SHA, and an equal `patchSha256`.

The same `readArtifact` path is used both when displaying the review and immediately before dispatching publication. Acceptance is therefore bound to the artifact's task ID, base commit, and exact patch bytes.

## Publication workflow

`.github/workflows/nautilus-publish.yml` is a separate dispatch and fresh GitHub-hosted job. It has no OpenAI secret, no model step, and a 10-minute timeout.

```yaml
permissions:
  actions: read
  contents: write
  pull-requests: write
```

Its dependencies are pinned:

- `actions/download-artifact@634f93cb2916e3fdff6788551b99b062d0335ce0` (`v5`)
- `actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09` (`v5`)

It downloads only the artifact with the approved task name from the approved generation run:

```yaml
with:
  name: nautilus-${{ inputs.task_id }}
  path: ${{ runner.temp }}/nautilus-review
  run-id: ${{ inputs.generation_run_id }}
  github-token: ${{ github.token }}
```

It then verifies the patch and manifest independently:

```bash
actual_sha="$(shasum -a 256 nautilus.patch | awk '{print $1}')"
test "$actual_sha" = "$NAUTILUS_PATCH_SHA"
```

The manifest must have version `1`, and its task ID, base SHA, and patch SHA must equal the approved workflow inputs.

The job checks out the exact approved base SHA with no persisted credentials, then applies the frozen patch with:

```bash
git apply --check "$RUNNER_TEMP/nautilus-review/nautilus.patch"
git apply --index --binary "$RUNNER_TEMP/nautilus-review/nautilus.patch"
```

It repeats the protected-path and binary checks against the staged result. Finally, it:

1. Refuses to continue if `refs/heads/nautilus/<task-id>` already exists.
2. Creates that branch locally.
3. Commits as `nautilus-bot` using the normalized task title.
4. Pushes exactly `HEAD:refs/heads/nautilus/<task-id>` without force.
5. Opens a draft PR against the repository's current default branch.

The PR body contains the verified report summary and states that the draft cannot change the live project by itself.

## Setup

### 1. Prepare the connected repository

The repository must:

- Be hosted on GitHub with Actions enabled.
- Contain both Nautilus workflows on its default branch.
- Permit the pinned actions used by those workflows.
- Permit workflows to request the declared `GITHUB_TOKEN` permissions.
- Contain an `OPENAI_API_KEY` repository Actions secret.
- Preferably be a Node/npm repository for this initial implementation.

The generate workflow only performs dependency setup for `package-lock.json` projects and only auto-runs `lint` and `build` package scripts.

### 2. Create the control token

Create a fine-grained GitHub token for one repository with the permissions listed above. Record it only in Vercel as `GITHUB_CONTROL_TOKEN`.

### 3. Configure Vercel

Create a Vercel project from this repository and configure all variables from `.env.example`. Ensure `NAUTILUS_REPOSITORY` points to the same repository that contains the workflows and `OPENAI_API_KEY` secret.

Deploy the production project, then create a private one-use pairing link:

```text
https://<your-nautilus-domain>/#pair=<NAUTILUS_ACCESS_TOKEN>
```

Do not send the token in a query parameter, analytics event, screenshot, public chat, or repository file.

### 4. Pair the phone

Open the link on the phone, confirm that the URL fragment disappears, and verify that the UI reports the configured project as Connected. Install the PWA from the browser menu if desired.

## Local and end-to-end testing

Install and run the complete static and API checks:

```bash
npm install
npm run check
```

`npm run dev` starts only the Vite frontend. Use Vercel's development server when testing the serverless API locally:

```bash
npx vercel dev
```

Provide the variables from `.env.example` through Vercel's local environment mechanism. Verify pairing directly:

```bash
curl \
  -H "Authorization: Bearer $NAUTILUS_ACCESS_TOKEN" \
  http://localhost:3000/api/session
```

Create a real task through the UI or API:

```bash
curl \
  -X POST \
  -H "Authorization: Bearer $NAUTILUS_ACCESS_TOKEN" \
  -H 'Content-Type: application/json' \
  http://localhost:3000/api/tasks \
  --data '{
    "title": "Clarify the empty state",
    "instructions": "Improve the empty-state copy without changing behavior.",
    "success": "The message explains the next action clearly.",
    "avoid": "Do not add dependencies."
  }'
```

End-to-end acceptance checklist:

1. Confirm a `Nautilus — prepare update` run starts at the recorded base SHA.
2. Confirm its job has only `contents: read` and checkout credentials are not persisted.
3. Confirm a successful run uploads one three-file artifact named for the task ID.
4. Confirm the phone reaches Ready for you and renders the real patch.
5. Accept it and confirm a separate `Nautilus — accept update` run starts.
6. Confirm the second run has no Codex step and no OpenAI key.
7. Confirm it pushes only `nautilus/<task-id>` and opens a draft PR.
8. Confirm the default branch remains unchanged and no merge occurs.
9. Repeat from the deployed PWA with the Mac powered off after dispatch.

For a negative test, try a task that edits `.github/workflows`, a lockfile, or an environment file. Generation must fail before uploading a review. A wrong patch hash or manifest value must fail publication before checkout/application.

## Security boundaries

The alpha intentionally separates generation from publication:

| Boundary | Guarantee in this alpha |
| --- | --- |
| Browser | Holds only the owner bearer token; never receives GitHub or OpenAI credentials. |
| Vercel API | Can dispatch and inspect workflows only in one configured repository. It cannot access the OpenAI key. |
| Generate job | Has repository read permission, a non-persisted checkout credential, and the OpenAI key only through the pinned Codex Action. It cannot push. |
| Frozen artifact | Contains only a patch, manifest, and report; patch bytes are content-addressed with SHA-256. |
| Owner approval | Causes a second verification of the same task ID, base SHA, and patch hash before publication dispatch. |
| Publish job | Has repository write permission but no model key or agent. It can publish only the already frozen patch through the fixed workflow. |
| Git history | Publication uses a new `nautilus/*` branch and draft PR; it never force-pushes or merges. |

Actions are pinned by full commit SHA to reduce action supply-chain drift. The generate worker uses a fresh GitHub-hosted VM, drops sudo before Codex runs, does not persist checkout credentials, and applies file/path/size gates after the agent finishes. The publish worker starts fresh and repeats the material gates before receiving a write path.

## Known limitations

- This is one shared owner credential, not individual identity, authorization, or an audit trail.
- The bearer token is long-lived in browser local storage. Rotating the Vercel variable revokes all devices at once.
- `GITHUB_CONTROL_TOKEN` is a long-lived fine-grained token. It is safer than a classic PAT but is not the final credential design.
- Prompts are sent as `workflow_dispatch` inputs and are retained in GitHub workflow metadata. Do not put secrets in prompts.
- The connected repository's code and dependencies are untrusted input. The alpha relies on a fresh hosted VM, the Codex Action's sandbox/proxy, no generate write token, and spend limits; it does not provide a Nautilus-controlled network egress proxy or microVM policy.
- The setup supports one fixed repository. There is no repository picker, organization tenancy, or team review.
- Only the latest 50 runs of each workflow appear in the application.
- Review artifacts expire after three days. An expired artifact cannot be accepted.
- The patch parser is intentionally simple and binary changes and symbolic links are rejected.
- Dependency installation is Node/npm-specific, uses `--ignore-scripts`, and may not prepare every project correctly.
- The reported Project checks currently cover conditional lint/build steps, not a guaranteed test suite.
- There is no cancellation API, webhook ingestion, persisted event log, notification service, or automatic recovery from GitHub webhook/API outages.
- The publish workflow uses the repository `GITHUB_TOKEN`. GitHub may place CI created by an automation-opened PR into an approval-required state; check the PR before merging.
- A failed publish after its branch was pushed cannot safely retry because the workflow refuses to reuse an existing branch. Repair requires manual inspection.
- GitHub Actions queue time, minutes, retention, policy, and availability apply.
- The service cannot see unpushed commits, unsaved files, local databases, machine-only tools, or local secrets.

## Next migration: GitHub App

Before allowing other users or repositories, replace both alpha credentials with a GitHub App and server-side sessions.

1. Install the app only on repositories explicitly selected by the user.
2. Use the GitHub App OAuth web flow with PKCE for identity; issue an HttpOnly, Secure, SameSite session cookie instead of exposing a bearer token to JavaScript.
3. Store immutable GitHub user, installation, and repository IDs and revalidate access on every sensitive action.
4. Use an expiring user access token for user-initiated generation and acceptance dispatches.
5. Initially request Metadata read, Contents read, Actions write, and Pull requests read.
6. For publication, mint a short-lived installation token narrowed to the exact repository and only Contents write plus Pull requests write after the reviewed hash is approved.
7. Keep Git and app credentials outside the generation sandbox. Use GitHub Actions OIDC to exchange the exact trusted workflow identity for a one-run broker token.
8. Fetch task prompts through that one-run channel instead of placing them in dispatch inputs.
9. Replace the repository `GITHUB_TOKEN` during publication with the short-lived GitHub App installation token so normal downstream CI events are created.
10. Add a durable database for runs and approvals, signed/deduplicated GitHub webhooks, polling reconciliation, revocation handling, rate limits, per-run budgets, artifact retention controls, and immutable audit events.

The two-stage invariant should remain after this migration: the model-capable worker never receives repository write credentials, and the write-capable publisher never runs the model or accepts a mutable patch.
