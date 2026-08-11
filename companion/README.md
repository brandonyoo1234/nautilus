# Nautilus desktop companion

The companion lets Nautilus use the Claude Code subscription already authorized on your computer. It does not upload Claude cookies, passwords, or account tokens. Your phone sends task text to Nautilus; this process polls the paired queue, runs `claude` locally, and reports the result.

## Setup

1. Install Claude Code and sign in once on the Mac: `npm install --global @anthropic-ai/claude-code`, then `claude`.
2. Clone the connected GitHub repository onto the Mac.
3. Copy the pairing token from your Nautilus connection link.
4. Start the companion from this repository:

```sh
NAUTILUS_URL=https://nautilus-zeta-steel.vercel.app \
NAUTILUS_PAIRING_TOKEN='paste-the-pairing-token' \
NAUTILUS_ROOT='/Users/you/Code/your-repo' \
node companion/nautilus-companion.mjs
```

Keep the process and Mac awake while a subscription task is running. After Claude finishes, review the result in Nautilus. Press **Accept** in Nautilus to let the companion commit and push the approved changes.

The current cloud/API-key path remains available when the Mac is asleep or powered off.
