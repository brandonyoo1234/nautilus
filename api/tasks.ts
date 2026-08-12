import type { ApiRequest, ApiResponse } from './_types.js'
import { createTask, getProject, handleError, listTasks, relay, relayUrl, requireMethod, requireOwner, sendJson, type GitHubContext, type LiveTask } from './_shared.js'
import { getCloudContext } from './_auth.js'

function context(request: ApiRequest): GitHubContext {
  const cloud = getCloudContext(request)
  if (cloud) return cloud
  requireOwner(request)
  const project = getProject()
  const token = process.env.GITHUB_CONTROL_TOKEN
  if (!token) throw new Error('GitHub control is not configured yet.')
  return { token, owner: project.owner, repo: project.repo }
}

function room(request: ApiRequest) {
  const authorization = Array.isArray(request.headers.authorization) ? request.headers.authorization[0] : request.headers.authorization
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : ''
  return Buffer.from(token, 'utf8').toString('base64url')
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET', 'POST'])
    const localMode = request.headers['x-nautilus-local-mode'] === '1'
    if (relayUrl() && localMode) {
      if (request.method === 'GET') return sendJson(response, 200, { tasks: (await relay<{ records: LiveTask[] }>(request, `/room/${room(request)}`)).records })
      const body = request.body as Record<string, unknown>
      const result = await relay<{ task: LiveTask }>(request, `/room/${room(request)}`, { method: 'POST', body: JSON.stringify({ type: 'create', ...body }) })
      return sendJson(response, 202, result)
    }
    const githubContext = context(request)

    if (request.method === 'GET') {
      return sendJson(response, 200, { tasks: await listTasks(githubContext) })
    }

    return sendJson(response, 202, { task: await createTask(githubContext, request.body) })
  } catch (error) {
    return handleError(response, error)
  }
}
