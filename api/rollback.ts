import type { ApiRequest, ApiResponse } from './_types.js'
import { ApiError, companionPaths, getProject, handleError, readRepositoryFile, requireMethod, requireOwner, sendJson, writeRepositoryFile, type CompanionRecord, type GitHubContext } from './_shared.js'

function context(request: ApiRequest): GitHubContext {
  requireOwner(request)
  const project = getProject()
  const token = process.env.GITHUB_CONTROL_TOKEN
  if (!token) throw new ApiError(503, 'Nautilus is not configured yet.')
  return { token, owner: project.owner, repo: project.repo }
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['POST'])
    const githubContext = context(request)
    const body = request.body && typeof request.body === 'object' ? request.body as Record<string, unknown> : {}
    const id = typeof body.id === 'string' ? body.id : ''
    if (!/^[a-f0-9]{12}$/.test(id)) throw new ApiError(400, 'That task ID is invalid.')
    const record = await readRepositoryFile<CompanionRecord>(githubContext, companionPaths.record(id))
    if (!record || record.execution !== 'companion') throw new ApiError(404, 'That companion task does not exist.')
    if (record.status !== 'accepted') throw new ApiError(409, 'Only an accepted companion task can be rolled back.')
    const now = new Date().toISOString()
    await writeRepositoryFile(githubContext, companionPaths.command(id), { id, action: 'rollback', createdAt: now }, `nautilus: request companion rollback ${id}`)
    const updated: CompanionRecord = { ...record, status: 'working', updatedAt: now }
    await writeRepositoryFile(githubContext, companionPaths.record(id), updated, `nautilus: start companion rollback ${id}`)
    return sendJson(response, 202, { task: updated })
  } catch (error) {
    return handleError(response, error)
  }
}
