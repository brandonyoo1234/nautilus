import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { ApiRequest, ApiResponse } from './_types.js'
import { ApiError, type GitHubContext } from './_shared.js'

const SESSION_COOKIE = 'nautilus_session'
const STATE_COOKIE = 'nautilus_oauth_state'
const WORKSPACE_COOKIE = 'nautilus_workspace'
const GUEST_WORKSPACE_COOKIE = 'nautilus_guest_workspace'
const MAX_AGE = 60 * 60 * 24 * 30

type GitHubSession = { accessToken: string; login: string; userId: number; createdAt: number }
export type WorkspaceSelection = { owner: string; repo: string; selectedAt: number }
export type GuestWorkspace = { id: string; name: string; createdAt: number; uploadPath?: string }

function secret() {
  const value = process.env.NAUTILUS_SESSION_SECRET
  if (!value || value.length < 32) throw new ApiError(503, 'Nautilus authentication is not configured yet.')
  return createHmac('sha256', value).update('nautilus-session-key').digest()
}

function b64(value: Uint8Array) {
  return Buffer.from(value).toString('base64url')
}

function fromB64(value: string) {
  return Buffer.from(value, 'base64url')
}

function seal(value: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', secret(), iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return `${b64(iv)}.${b64(cipher.getAuthTag())}.${b64(encrypted)}`
}

function open(value: string) {
  try {
    const [iv, tag, encrypted] = value.split('.').map(fromB64)
    const decipher = createDecipheriv('aes-256-gcm', secret(), iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
  } catch {
    throw new ApiError(401, 'Your sign-in session has expired. Please sign in again.')
  }
}

function parseCookies(request: ApiRequest) {
  const raw = request.headers.cookie
  const header = Array.isArray(raw) ? raw[0] : raw
  return Object.fromEntries((header || '').split(';').map((part) => part.trim().split('=' as const, 2)).filter(([key, value]) => key && value))
}

function appUrl(request: ApiRequest) {
  return process.env.NAUTILUS_APP_URL || `${request.headers['x-forwarded-proto'] || 'https'}://${request.headers.host || 'localhost:5173'}`
}

function callbackUrl(request: ApiRequest) {
  return process.env.GITHUB_OAUTH_CALLBACK_URL || `${appUrl(request)}/api/auth-github-callback`
}

function secureCookie(name: string, value: string, maxAge: number) {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
}

export function githubStart(request: ApiRequest, response: ApiResponse) {
  const clientId = process.env.GITHUB_OAUTH_CLIENT_ID
  if (!clientId) return response.redirect(`${appUrl(request)}/?auth_error=github_not_configured`)
  const nonce = randomBytes(24).toString('hex')
  const state = `${b64(Buffer.from(JSON.stringify({ nonce, createdAt: Date.now() })))}.${b64(createHmac('sha256', secret()).update(nonce).digest())}`
  response.setHeader('Set-Cookie', secureCookie(STATE_COOKIE, state, 600))
  const params = new URLSearchParams({ client_id: clientId, redirect_uri: callbackUrl(request), scope: 'read:user user:email repo workflow', state })
  return response.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`)
}

export function verifyState(request: ApiRequest, state: string) {
  const cookieState = parseCookies(request)[STATE_COOKIE]
  if (!cookieState || !state || cookieState !== state) throw new ApiError(401, 'The GitHub sign-in request expired. Please try again.')
  const [payload, signature] = state.split('.')
  const data = JSON.parse(fromB64(payload).toString('utf8')) as { nonce: string; createdAt: number }
  const expected = createHmac('sha256', secret()).update(data.nonce).digest()
  if (!signature || !timingSafeEqual(fromB64(signature), expected) || Date.now() - data.createdAt > 10 * 60 * 1000) {
    throw new ApiError(401, 'The GitHub sign-in request expired. Please try again.')
  }
}

export async function githubCallback(request: ApiRequest, response: ApiResponse, code: string, state: string) {
  verifyState(request, state)
  const clientId = process.env.GITHUB_OAUTH_CLIENT_ID
  const clientSecret = process.env.GITHUB_OAUTH_CLIENT_SECRET
  if (!clientId || !clientSecret) throw new ApiError(503, 'GitHub sign-in is not configured yet.')
  const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: callbackUrl(request), state }),
  })
  const token = await tokenResponse.json() as { access_token?: string; error?: string }
  if (!tokenResponse.ok || !token.access_token) throw new ApiError(401, token.error || 'GitHub could not complete sign-in.')
  const userResponse = await fetch('https://api.github.com/user', { headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token.access_token}` } })
  if (!userResponse.ok) throw new ApiError(401, 'GitHub sign-in did not return a valid user.')
  const user = await userResponse.json() as { id: number; login: string }
  const session: GitHubSession = { accessToken: token.access_token, login: user.login, userId: user.id, createdAt: Date.now() }
  response.setHeader('Set-Cookie', [secureCookie(SESSION_COOKIE, seal(JSON.stringify(session)), MAX_AGE), secureCookie(STATE_COOKIE, '', 0)])
  return response.redirect(`${appUrl(request)}/?signed_in=1`)
}

export function getGitHubSession(request: ApiRequest) {
  const cookie = parseCookies(request)[SESSION_COOKIE]
  if (!cookie) return null
  try {
    const session = JSON.parse(open(cookie)) as GitHubSession
    if (!session.accessToken || !session.login || Date.now() - session.createdAt > MAX_AGE * 1000) return null
    return session
  } catch {
    return null
  }
}

export function clearSession(response: ApiResponse) {
  response.setHeader('Set-Cookie', [secureCookie(SESSION_COOKIE, '', 0), secureCookie(WORKSPACE_COOKIE, '', 0)])
}

export function getWorkspace(request: ApiRequest) {
  const cookie = parseCookies(request)[WORKSPACE_COOKIE]
  if (!cookie) return null
  try {
    const workspace = JSON.parse(open(cookie)) as WorkspaceSelection
    return workspace.owner && workspace.repo ? workspace : null
  } catch {
    return null
  }
}

export function getCloudContext(request: ApiRequest): GitHubContext | null {
  const session = getGitHubSession(request)
  const workspace = getWorkspace(request)
  if (!session || !workspace) return null
  return { token: session.accessToken, owner: workspace.owner, repo: workspace.repo }
}

export function setWorkspace(response: ApiResponse, workspace: WorkspaceSelection) {
  response.setHeader('Set-Cookie', secureCookie(WORKSPACE_COOKIE, seal(JSON.stringify(workspace)), MAX_AGE))
}

export function getGuestWorkspace(request: ApiRequest) {
  const cookie = parseCookies(request)[GUEST_WORKSPACE_COOKIE]
  if (!cookie) return null
  try {
    const workspace = JSON.parse(open(cookie)) as GuestWorkspace
    return workspace.id && workspace.name ? workspace : null
  } catch {
    return null
  }
}

export function createGuestWorkspace(response: ApiResponse, name: string) {
  const workspace: GuestWorkspace = { id: randomBytes(18).toString('hex'), name, createdAt: Date.now() }
  response.setHeader('Set-Cookie', secureCookie(GUEST_WORKSPACE_COOKIE, seal(JSON.stringify(workspace)), MAX_AGE))
  return workspace
}

export function setGuestWorkspace(response: ApiResponse, workspace: GuestWorkspace) {
  response.setHeader('Set-Cookie', secureCookie(GUEST_WORKSPACE_COOKIE, seal(JSON.stringify(workspace)), MAX_AGE))
}
