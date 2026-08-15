import type { ApiRequest, ApiResponse } from './_types.js'
import { acceptTask, ApiError, getProject, handleError, relay, relayUrl, requireMethod, requireOwner, sendJson, type GitHubContext, type LiveTask } from './_shared.js'
import { getCloudContext } from './_auth.js'

function room(request: ApiRequest) {
  const authorization = Array.isArray(request.headers.authorization) ? request.headers.authorization[0] : request.headers.authorization
  return Buffer.from(authorization?.startsWith('Bearer ') ? authorization.slice(7) : '', 'utf8').toString('base64url')
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['POST'])
    const body = request.body && typeof request.body === 'object' ? request.body as Record<string, unknown> : {}
    const id = typeof body.id === 'string' ? body.id : ''
    if (!id) throw new ApiError(400, 'Choose a task first.')
    if (relayUrl() && request.headers['x-nautilus-local-mode'] === '1') {
      return sendJson(response, 200, await relay<{ task: LiveTask }>(request, `/room/${room(request)}`, { method: 'POST', body: JSON.stringify({ type: 'accept', id }) }))
    }
    const cloud = getCloudContext(request)
    const githubContext: GitHubContext = cloud || (() => { requireOwner(request); const project = getProject(); if (!process.env.GITHUB_CONTROL_TOKEN) throw new ApiError(503, 'GitHub control is not configured yet.'); return { token: process.env.GITHUB_CONTROL_TOKEN, owner: project.owner, repo: project.repo } })()
    return sendJson(response, 200, { task: await acceptTask(githubContext, id) })
  } catch (error) {
    return handleError(response, error)
  }
}
