import type { ApiRequest, ApiResponse } from './_types.js'
import { ApiError, getProject, getTask, handleError, relay, relayUrl, requireMethod, requireOwner, sendJson, type GitHubContext, type LiveTask } from './_shared.js'
import { getCloudContext } from './_auth.js'

function room(request: ApiRequest) {
  const authorization = Array.isArray(request.headers.authorization) ? request.headers.authorization[0] : request.headers.authorization
  return Buffer.from(authorization?.startsWith('Bearer ') ? authorization.slice(7) : '', 'utf8').toString('base64url')
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET'])
    const cloud = getCloudContext(request)
    const githubContext: GitHubContext = cloud || (() => { requireOwner(request); const project = getProject(); if (!process.env.GITHUB_CONTROL_TOKEN) throw new ApiError(503, 'GitHub control is not configured yet.'); return { token: process.env.GITHUB_CONTROL_TOKEN, owner: project.owner, repo: project.repo } })()
    const id = Array.isArray(request.query.id) ? request.query.id[0] : request.query.id
    if (!id) throw new ApiError(400, 'Choose a task first.')
    if (relayUrl() && request.headers['x-nautilus-local-mode'] === '1') {
      return sendJson(response, 200, { task: (await relay<{ records: LiveTask[] }>(request, `/room/${room(request)}`)).records.find((task) => task.id === id) })
    }
    return sendJson(response, 200, { task: await getTask(githubContext, id) })
  } catch (error) {
    return handleError(response, error)
  }
}
