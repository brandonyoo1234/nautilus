import type { ApiRequest, ApiResponse } from './_types.js'
import { acceptTask, ApiError, getProject, handleError, requireMethod, requireOwner, sendJson, type GitHubContext } from './_shared.js'
import { getCloudContext } from './_auth.js'

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['POST'])
    const cloud = getCloudContext(request)
    const githubContext: GitHubContext = cloud || (() => { requireOwner(request); const project = getProject(); if (!process.env.GITHUB_CONTROL_TOKEN) throw new ApiError(503, 'GitHub control is not configured yet.'); return { token: process.env.GITHUB_CONTROL_TOKEN, owner: project.owner, repo: project.repo } })()
    const body = request.body && typeof request.body === 'object' ? request.body as Record<string, unknown> : {}
    const id = typeof body.id === 'string' ? body.id : ''
    if (!id) throw new ApiError(400, 'Choose a task first.')
    return sendJson(response, 200, { task: await acceptTask(githubContext, id) })
  } catch (error) {
    return handleError(response, error)
  }
}
