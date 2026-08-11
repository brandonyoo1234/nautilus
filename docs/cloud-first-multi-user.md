# Nautilus cloud-first multi-user alpha

This is the product contract for the next Nautilus version. It replaces the current owner-only pairing flow; it is not a claim that the deployed owner alpha already supports multiple users.

## What a person does

1. Sign in with GitHub.
2. Choose **Connect a repository** (browser folder upload is not in this slice yet).
3. Choose an agent provider: OpenAI Codex, Anthropic Claude, or another supported adapter.
4. Approve the provider connection and choose the project permissions.
5. Describe the change in plain language.
6. Review the generated patch, then export it or open a draft review.

The user never needs to understand branches, workflow runs, or pull requests to complete the happy path.

## The powered-off boundary

Nautilus does not remotely read an arbitrary powered-off Mac. A folder must be copied to a cloud workspace first. The current deployed slice supports:

- GitHub repositories, using the latest pushed commit.
- One-click installation of the Nautilus GitHub Actions workflows into the selected repository.
- A browser upload and small desktop sync helper are planned next; both must upload local changes before sleep.

Unsaved files, local databases, ignored files, and machine-only secrets remain unavailable until explicitly synced.

## Identity and provider ownership

No-login is incompatible with multi-user private folders and personal agent accounts. The alpha uses GitHub OAuth for identity and repository consent. Each user connects their own provider API key for cloud execution; Nautilus never uses the builder's personal Claude or Codex account. A paid ChatGPT/Codex or Claude subscription is not silently treated as a cloud API key. Anthropic’s supported local Claude Code login can be used through the opt-in desktop companion, while powered-off cloud jobs still require an API key.

### Claude Pro/Max boundary

Claude Pro/Max can sign in to Claude Code on a supported local machine, and Anthropic documents `claude -p`/Agent SDK usage with a Claude plan. Nautilus uses that supported local path only: the companion runs on the user’s computer and keeps the login there. It does not collect browser cookies, passwords, or undocumented session tokens. Powered-off cloud jobs use an Anthropic API key instead.

Provider credentials are stored server-side in the user's workspace secret store. They are injected only into an isolated run and are never sent to the phone, prompt, patch, logs, or browser storage.

## Required server pieces

- GitHub OAuth application with a callback URL.
- Encrypted server-side sessions.
- A database mapping user → workspace → provider connection → run history.
- Per-run isolated worker with a narrow repository token.
- Provider adapters with a common `plan`, `edit`, `check`, and `cancel` contract.
- Review-bound approvals tied to the exact base commit and generated artifact hash.

The existing Actions workflows are still the execution engine in this alpha. The signed-in workspace context now scopes task requests, while durable run history, isolated workers, and additional provider adapters remain follow-up work.

## Recommended setup defaults

- GitHub OAuth as the only sign-in method initially.
- GitHub repository connection first; add browser folder upload second.
- OpenAI Codex, Claude Code, and OpenAI-compatible Responses API connections are supported. Add provider-sanctioned account OAuth adapters only when their terms and token flow support cloud execution.
- Review-first, draft output only, no direct default-branch writes.
- One workspace per connected project and a clear “Disconnect” action.
