# Nautilus: portfolio case study

## The problem

Phone prompts are convenient, but most coding tools assume the project’s computer is open. That is especially inconvenient while travelling: the laptop may be packed away, asleep, offline, or running on a limited battery.

## The key product decision

Nautilus does not pretend a powered-off computer can execute code. It moves the off-device path to a cloud worker backed by Git, while keeping a local companion for private or unpushed files. This makes the promise technically honest:

- pushed repository code can be changed while the laptop is off;
- local-only files still require an awake computer;
- Claude Pro/Max users can use Anthropic’s official Claude Code web session, rather than handing a subscription credential to a third party.

## How the workflow works

1. A user connects a repository with GitHub OAuth.
2. Nautilus installs pinned workflows and stores the user’s provider secret in repository Actions secrets.
3. A phone prompt starts a read-only generation run against the latest pushed commit.
4. Nautilus freezes and hashes the patch for review.
5. A separate, explicitly approved workflow publishes only a `nautilus/*` branch and draft pull request.

## Engineering tradeoffs

**GitHub Actions first.** It keeps the alpha inexpensive and easy to explain, at the cost of queue latency and less control than a dedicated sandbox fleet.

**Review before write.** The extra click is intentional. A model can propose a useful change without receiving unrestricted write access.

**Provider credentials belong to the user.** Nautilus supports API-key-backed cloud runs and official provider handoffs; it does not collect browser cookies or attempt to resell a consumer subscription.

**PWA before native apps.** A responsive web app ships to phones immediately and leaves room for push notifications later.

## Reliability and safety work

The repository includes encrypted sessions, request-size limits, strict task-state transitions, immutable artifact checks, scoped publication rules, CSP/HSTS headers, and legal/security pages. The remaining production work is explicit rather than hidden: durable run storage, retries and idempotency, stronger sandbox isolation, spend caps, audit logs, and a GitHub App migration.

## What I would measure next

- time from prompt to reviewable patch;
- percentage of runs accepted without manual edits;
- failed-run and retry rate;
- time saved versus opening the laptop;
- accidental-change rate and rollback frequency;
- cost per accepted change.

## Resume-ready summary

> Built Nautilus, a review-first mobile control plane for cloud coding agents, using React/Vercel, GitHub OAuth and Actions, encrypted workspace sessions, immutable patch verification, and least-privilege publication workflows; documented and enforced the boundary between cloud execution, local files, and provider subscription sessions.
