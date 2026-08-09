# Nautilus cloud-first multi-user alpha

This is the product contract for the next Nautilus version. It replaces the current owner-only pairing flow; it is not a claim that the deployed owner alpha already supports multiple users.

## What a person does

1. Sign in with GitHub.
2. Choose **Connect a repository** or **Upload a folder**.
3. Choose an agent provider: OpenAI Codex, Anthropic Claude, or another supported adapter.
4. Approve the provider connection and choose the project permissions.
5. Describe the change in plain language.
6. Review the generated patch, then export it or open a draft review.

The user never needs to understand branches, workflow runs, or pull requests to complete the happy path.

## The powered-off boundary

Nautilus does not remotely read an arbitrary powered-off Mac. A folder must be copied to a cloud workspace first. The first alpha supports:

- GitHub repositories, using the latest pushed commit.
- A browser upload that creates a private cloud workspace.
- A small desktop sync helper later, which uploads local changes before sleep.

Unsaved files, local databases, ignored files, and machine-only secrets remain unavailable until explicitly synced.

## Identity and provider ownership

No-login is incompatible with multi-user private folders and personal agent accounts. The alpha uses GitHub OAuth for identity and repository consent. Each user connects their own provider account or API key; Nautilus never uses the builder's personal Claude or Codex account.

Provider credentials are stored server-side in the user's workspace secret store. They are injected only into an isolated run and are never sent to the phone, prompt, patch, logs, or browser storage.

## Required server pieces

- GitHub OAuth application with a callback URL.
- Encrypted server-side sessions.
- A database mapping user → workspace → provider connection → run history.
- Per-run isolated worker with a narrow repository token.
- Provider adapters with a common `plan`, `edit`, `check`, and `cancel` contract.
- Review-bound approvals tied to the exact base commit and generated artifact hash.

The existing Actions owner alpha can remain as a compatibility path while this coordinator is built. It must not be presented as the multi-user implementation.

## Recommended setup defaults

- GitHub OAuth as the only sign-in method initially.
- GitHub repository connection first; add browser folder upload second.
- OpenAI and Anthropic API connections first; add other agents through adapters.
- Review-first, draft output only, no direct default-branch writes.
- One workspace per connected project and a clear “Disconnect” action.

