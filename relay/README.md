# Nautilus local relay

This is the GitHub-free transport for local-folder mode. It stores only task text, task state, and a short agent summary. The companion still runs the provider CLI and edits files locally; project files and provider credentials never enter the relay.

## One-time owner setup

1. Install Wrangler: `npm install --global wrangler`.
2. Authenticate: `wrangler login`.
3. Create a random relay secret: `openssl rand -hex 32`.
4. Deploy from this directory: `wrangler deploy`.
5. Add the deployed URL to the companion as `NAUTILUS_RELAY_URL`. The existing pairing token becomes the private room key; no second secret is needed.

The free Workers plan supports SQLite-backed Durable Objects with a daily request allowance. Upgrade only if usage exceeds that allowance. The relay can be self-hosted in the user's own Cloudflare account, so Nautilus does not pay for customer traffic or store customer code.

This is intentionally separate from the Vercel app: Vercel's stateless functions are not a reliable long-lived queue for sleeping computers.
