# Nautilus desktop companion

The companion lets Nautilus use the coding agent already authorized on your computer. Claude Code Pro/Max subscriptions and Codex CLI account logins work locally; any other CLI agent can be configured too. It does not upload provider cookies, passwords, project files, or account tokens. Your phone sends task text to the local relay; this process polls the paired queue, runs the selected agent locally, and reports the result.

## Setup

1. Install Claude Code and sign in once on the Mac: `npm install --global @anthropic-ai/claude-code`, then `claude`.
2. Put any local project folder on the Mac. It does not need to be on GitHub.
3. Copy the pairing token from your Nautilus connection link.
4. Start the companion from this repository:

```sh
NAUTILUS_URL=https://nautilus-zeta-steel.vercel.app \
NAUTILUS_RELAY_URL=https://nautilus-local-relay.nautilus-local-relay.workers.dev \
NAUTILUS_PAIRING_TOKEN='paste-the-pairing-token' \
NAUTILUS_ROOT='/Users/you/Code/your-repo' \
node companion/nautilus-companion.mjs
```

Claude Code is the default. For a locally authorized Codex CLI account, set `NAUTILUS_AGENT=codex`:

```sh
NAUTILUS_AGENT=codex \
NAUTILUS_URL=https://nautilus-zeta-steel.vercel.app \
NAUTILUS_PAIRING_TOKEN='paste-the-pairing-token' \
NAUTILUS_ROOT='/Users/you/Code/your-repo' \
node companion/nautilus-companion.mjs
```

For another coding CLI, set its executable and JSON argument template. The `{prompt}` placeholder is replaced with the Nautilus request:

```sh
NAUTILUS_AGENT=custom \
NAUTILUS_AGENT_COMMAND='your-agent' \
NAUTILUS_AGENT_ARGS='["run","{prompt}"]' \
NAUTILUS_URL=https://nautilus-zeta-steel.vercel.app \
NAUTILUS_PAIRING_TOKEN='paste-the-pairing-token' \
NAUTILUS_ROOT='/Users/you/Code/your-repo' \
node companion/nautilus-companion.mjs
```

Keep the process and Mac awake while a subscription task is running. After Claude finishes, review the result in Nautilus. Press **Accept** in Nautilus to let the companion commit and push the approved changes.

The companion removes `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` for Claude and `OPENAI_API_KEY` for Codex, so those paths use the signed-in account instead of accidentally billing an API account. Provider plan limits still apply; usage credits or API billing may apply if you explicitly enable them.

The current cloud/API-key path remains available when the Mac is asleep or powered off.
