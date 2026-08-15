# Nautilus product and architecture plan

## Feasibility decision

A computer that is fully powered off cannot host an agent or reliably receive a prompt. Wake-on-LAN is network- and hardware-dependent, exposes a fragile security boundary, and still leaves travel connectivity unresolved. Nautilus therefore treats the laptop as optional: execution happens in a cloud workspace backed by Git.

The first product should be a progressive web app. It works on phones, tablets, and desktop browsers, can be installed without an app-store release, and can later receive push notifications.

## MVP boundary

- One isolated workspace per repository.
- One coding agent per run.
- Prompt, progress, questions, approvals, logs, test results, mobile diff, and commit.
- Review-first by default. Secrets, destructive commands, pushes, and deploys always require explicit approval.
- Git is the source of truth. No attempt to manipulate a sleeping laptop.

The implemented alpha supports a GitHub-OAuth workspace path plus a backwards-compatible owner pairing flow and an explicit demo mode. Each workspace selects a repository and provider configuration; the generation and publication workflows remain separate.

## Current capability truth

- **Computer connection:** the cloud path does not remotely control or wake a laptop. The optional local companion is a separate, user-run bridge for local files and requires the computer to be awake.
- **Laptop fully off:** after a live task is dispatched, GitHub Actions continues in the cloud without the laptop. Demo mode remains browser-only.
- **Available code:** live mode sees only the selected pushed Git commit. Unsaved files, unpushed commits, local databases, and machine-only secrets are unavailable.
- **Agent execution:** the cloud path runs a pinned GitHub-hosted worker using the selected repository’s provider secret. The local companion can invoke Claude Code, Codex CLI, or another configured coding CLI using the user’s existing local authorization. Claude subscription users can also use the official Claude Code web handoff; Nautilus does not proxy subscription credentials.
- **Review and publication:** generation produces a frozen, verified patch and cannot push. Accepting that exact patch dispatches a separate worker with no model key; it may create only a `nautilus/*` branch and draft GitHub review.
- **Safety today:** the OAuth/workspace path has encrypted sessions, scoped repository workflows, strict task transitions, and review-first publication. It remains an alpha and has not received an independent security audit.

No separate Nautilus password is necessary for an initial GitHub-only product, but authentication is unavoidable for private repositories and pushing. A narrowly scoped GitHub App authorization should serve as identity and repository consent.

## Production shape

```text
Phone / browser PWA
        |
HTTPS + realtime event stream
        |
Nautilus API / run coordinator
        |----------------------|
Workspace scheduler       Git provider app
        |                       |
Ephemeral VM/container <--- cloned repository
        |
Agent adapter (Codex / Claude / Hermes / other)
```

The coordinator owns run state and policy, while the agent adapter normalizes prompts, events, tool approvals, and results. Workspaces receive short-lived credentials and outbound-network policy. A future desktop helper may upload uncommitted work before sleep, but it is an enhancement rather than a runtime dependency.

## Reliability requirements

- Persist run state, ordered events, approvals, attempts, and frozen artifact hashes before streaming them to a phone.
- Enqueue work through a transactional outbox and durable queue; use stable idempotency keys and bounded retries.
- Record worker heartbeats and checkpoints. A reconnecting phone requests events after its last sequence number.
- Never blindly retry a push. Query the Git provider first and verify the intended commit SHA.
- Bind approval to an exact base SHA, tree SHA, and artifact hash; any subsequent edit invalidates approval.
- Apply hard runtime, compute, storage, and spend limits to every run.

## Security and publishing policy

- One fresh, unprivileged microVM or equivalent strong isolation boundary per run.
- No host mounts, Docker socket, cloud metadata access, or control-plane network access.
- Default-deny outbound networking with explicit package-registry allowlists.
- Git and model credentials remain outside the agent sandbox behind scoped brokers.
- Short-lived, single-repository GitHub App tokens are minted only when needed and never placed in prompts or logs.
- Pushes require a new human approval after secret/path scanning.
- Only `nautilus/*` branches may be created; force-push, ref deletion, direct default-branch writes, merges, deployments, and releases are forbidden in the MVP.

## Delivery phases

1. **Current owner alpha:** paired PWA, protected serverless API, Codex generation in read-only GitHub Actions, verified patch review, and separately approved draft publication.
2. **Multi-user alpha:** GitHub App installation, secure server-side sessions, database-backed run mappings, webhooks, cancellation, and audit logs.
3. **Private beta:** secrets vault, notifications, budget/runtime caps, resumable workspaces, and stronger policy controls.
4. **Expansion:** multiple agent adapters, desktop pre-sleep sync helper, team review, and deployment integrations.

## Primary implementation references

- [OpenAI: Work with Codex from anywhere](https://openai.com/index/work-with-codex-from-anywhere/)
- [Anthropic: Claude Code on the web](https://code.claude.com/docs/en/claude-code-on-the-web)
- [Nous Research: Hermes Agent](https://github.com/NousResearch/hermes-agent)
- [GitHub: Authenticating as a GitHub App installation](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app-installation)
- [GitHub: GitHub App best practices](https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/best-practices-for-creating-a-github-app)
- [GitHub: Git references API](https://docs.github.com/en/rest/git/refs)
- [AWS: Transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html)
- [Firecracker microVM](https://github.com/firecracker-microvm/firecracker)
- [Apple: Web Push for web apps](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers)
- [Daytona: isolated sandboxes](https://www.daytona.io/docs/sandboxes)
