import sodium from 'libsodium-wrappers'
import type { ApiRequest, ApiResponse } from './_types.js'
import { getGitHubSession, getWorkspace } from './_auth.js'
import { ApiError, handleError, requireMethod, sendJson } from './_shared.js'

type Provider = 'openai-codex' | 'anthropic-claude' | 'openai-compatible'

function sessionAndWorkspace(request: ApiRequest) {
  const session = getGitHubSession(request)
  if (!session) throw new ApiError(401, 'Sign in with GitHub before connecting an agent.')
  const workspace = getWorkspace(request)
  if (!workspace) throw new ApiError(409, 'Connect a project before connecting an agent.')
  return { session, workspace }
}

async function github<T>(token: string, path: string, init?: RequestInit) {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2026-03-10',
      'User-Agent': 'nautilus-cloud-alpha',
      ...init?.headers,
    },
  })
  if (!response.ok) throw new ApiError(response.status === 401 ? 401 : 502, 'GitHub could not update this project.')
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

async function encryptSecret(value: string, publicKey: string) {
  await sodium.ready
  const encrypted = sodium.crypto_box_seal(value, sodium.from_base64(publicKey, sodium.base64_variants.ORIGINAL))
  return sodium.to_base64(encrypted, sodium.base64_variants.ORIGINAL)
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET', 'POST'])
    const { session, workspace } = sessionAndWorkspace(request)
    const base = `/repos/${encodeURIComponent(workspace.owner)}/${encodeURIComponent(workspace.repo)}`
    if (request.method === 'GET') {
      const result = await github<{ secrets: Array<{ name: string }> }>(session.accessToken, `${base}/actions/secrets?per_page=100`)
      const names = new Set(result.secrets.map((secret) => secret.name))
      return sendJson(response, 200, {
        providers: [
          {
            id: 'openai-codex',
            name: 'OpenAI Codex',
            configured: names.has('OPENAI_API_KEY') || names.has('CODEX_ACCESS_TOKEN'),
            available: true,
            accountAvailable: true,
            accountNote: 'Business/Enterprise workspaces can use a Codex access token for cloud automation. For a local Plus/Pro Codex login, use the Nautilus companion; cloud jobs use an OpenAI API key or supported access token.',
          },
          {
            id: 'anthropic-claude',
            name: 'Claude',
            configured: names.has('ANTHROPIC_API_KEY'),
            available: true,
            accountAvailable: false,
            accountNote: 'Claude Pro/Max can power Nautilus companion tasks through your local Claude Code login. For cloud jobs, use an Anthropic API key; subscription credentials must stay in Anthropic’s own Claude Code web/CLI surfaces.',
            note: 'Runs Claude Code in a separate, review-first GitHub Actions job.',
          },
          {
            id: 'openai-compatible',
            name: 'Any OpenAI-compatible provider',
            configured: names.has('NAUTILUS_CUSTOM_API_KEY') && names.has('NAUTILUS_CUSTOM_API_URL') && names.has('NAUTILUS_CUSTOM_MODEL'),
            available: true,
            accountAvailable: false,
            note: 'Use any provider or gateway that exposes the OpenAI Responses API. Nautilus sends the token as a bearer credential from the cloud runner.',
          },
        ],
      })
    }
    if (!request.body || typeof request.body !== 'object') throw new ApiError(400, 'Choose an agent and add its key.')
    const body = request.body as Record<string, unknown>
    const provider = body.provider as Provider
    const credentialType = body.credentialType === 'codex-access-token' ? 'codex-access-token' : 'api-key'
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : ''
    const endpoint = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : ''
    const model = typeof body.model === 'string' ? body.model.trim() : ''
    let endpointUrl: URL | undefined
    if (endpoint) {
      try { endpointUrl = new URL(endpoint) } catch { throw new ApiError(400, 'Enter a valid HTTPS Responses API URL.') }
      if (endpointUrl.protocol !== 'https:' || endpointUrl.username || endpointUrl.password || endpoint.length > 300) throw new ApiError(400, 'Enter a valid HTTPS Responses API URL.')
    }
    if (!['openai-codex', 'anthropic-claude', 'openai-compatible'].includes(provider) || apiKey.length < 20 || apiKey.length > 500 || (credentialType === 'codex-access-token' && provider !== 'openai-codex') || (provider === 'openai-compatible' && (!endpointUrl || model.length < 1 || model.length > 120))) {
      throw new ApiError(400, 'Enter a valid provider key.')
    }
    const secretName = credentialType === 'codex-access-token' ? 'CODEX_ACCESS_TOKEN' : provider === 'openai-codex' ? 'OPENAI_API_KEY' : provider === 'anthropic-claude' ? 'ANTHROPIC_API_KEY' : 'NAUTILUS_CUSTOM_API_KEY'
    const publicKey = await github<{ key: string; key_id: string }>(session.accessToken, `${base}/actions/secrets/public-key`)
    const encryptedValue = await encryptSecret(apiKey, publicKey.key)
    await github(session.accessToken, `${base}/actions/secrets/${secretName}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ encrypted_value: encryptedValue, key_id: publicKey.key_id }),
    })
    if (provider === 'openai-compatible' && endpointUrl) {
      const encryptedEndpoint = await encryptSecret(endpointUrl.toString(), publicKey.key)
      await github(session.accessToken, `${base}/actions/secrets/NAUTILUS_CUSTOM_API_URL`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ encrypted_value: encryptedEndpoint, key_id: publicKey.key_id }),
      })
      const encryptedModel = await encryptSecret(model, publicKey.key)
      await github(session.accessToken, `${base}/actions/secrets/NAUTILUS_CUSTOM_MODEL`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ encrypted_value: encryptedModel, key_id: publicKey.key_id }),
      })
    }
    return sendJson(response, 200, { provider, credentialType, configured: true, secretName })
  } catch (error) {
    return handleError(response, error)
  }
}
