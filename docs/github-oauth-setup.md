# GitHub sign-in setup

The deployed sign-in flow needs a GitHub OAuth App. Create it at **GitHub → Settings → Developer settings → OAuth Apps → New OAuth App**.

Use:

- **Application name:** Nautilus
- **Homepage URL:** `https://nautilus-zeta-steel.vercel.app`
- **Authorization callback URL:** `https://nautilus-zeta-steel.vercel.app/api/auth-github-callback`
- **Application description:** optional

Copy the generated client ID and create a client secret. Add both as encrypted Vercel environment variables named `GITHUB_OAUTH_CLIENT_ID` and `GITHUB_OAUTH_CLIENT_SECRET`, together with:

```dotenv
NAUTILUS_APP_URL=https://nautilus-zeta-steel.vercel.app
GITHUB_OAUTH_CALLBACK_URL=https://nautilus-zeta-steel.vercel.app/api/auth-github-callback
```

Redeploy after adding them. Nautilus requests repository/workflow access because it needs to dispatch the project workflows, install them into a selected repository, and read review artifacts. Users can revoke access from GitHub at any time.
