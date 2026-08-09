import type { ApiRequest, ApiResponse } from './_types.js'
import { createTask, getProject, handleError, listTasks, requireMethod, requireOwner, sendJson, type GitHubContext } from './_shared.js'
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

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET', 'POST'])
    const githubContext = context(request)

    if (request.method === 'GET') {
      return sendJson(response, 200, { tasks: await listTasks(githubContext) })
    }

    return sendJson(response, 202, { task: await createTask(githubContext, request.body) })
  } catch (error) {
    return handleError(response, error)
  }
}
