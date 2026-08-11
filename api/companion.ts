import type { ApiRequest, ApiResponse } from './_types.js'
import {
  ApiError,
  companionPaths,
  deleteRepositoryFile,
  getProject,
  handleError,
  listRepositoryFiles,
  readRepositoryFile,
  requireMethod,
  requireOwner,
  sendJson,
  writeRepositoryFile,
  type CompanionRecord,
  type GitHubContext,
} from './_shared.js'

type CompanionInbox = { id: string; title: string; instructions: string; success?: string; avoid?: string; provider?: string; createdAt: string }
type CompanionCommand = { id: string; action: 'push' | 'rollback'; createdAt: string }

function context(request: ApiRequest): GitHubContext {
  requireOwner(request)
  const project = getProject()
  const token = process.env.GITHUB_CONTROL_TOKEN
  if (!token) throw new ApiError(503, 'Nautilus companion is not configured yet.')
  return { token, owner: project.owner, repo: project.repo }
}

async function records(context: GitHubContext) {
  const files = await listRepositoryFiles(context, '.nautilus/companion/records')
  const result: CompanionRecord[] = []
  for (const file of files.filter((item) => item.type === 'file' && item.name.endsWith('.json')).slice(0, 30)) {
    const record = await readRepositoryFile<CompanionRecord>(context, file.path)
    if (record) result.push(record)
  }
  return result.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET', 'POST'])
    const githubContext = context(request)
    if (request.method === 'GET') {
      const [inboxFiles, commandFiles] = await Promise.all([
        listRepositoryFiles(githubContext, '.nautilus/companion/inbox'),
        listRepositoryFiles(githubContext, '.nautilus/companion/commands'),
      ])
      const tasks: CompanionInbox[] = []
      for (const file of inboxFiles.filter((item) => item.type === 'file').slice(0, 5)) {
        const task = await readRepositoryFile<CompanionInbox>(githubContext, file.path)
        if (task) tasks.push(task)
      }
      const commands: CompanionCommand[] = []
      for (const file of commandFiles.filter((item) => item.type === 'file').slice(0, 5)) {
        const command = await readRepositoryFile<CompanionCommand>(githubContext, file.path)
        if (command) commands.push(command)
      }
      return sendJson(response, 200, { tasks, commands, records: await records(githubContext) })
    }

    if (!request.body || typeof request.body !== 'object') throw new ApiError(400, 'Companion event is missing.')
    const body = request.body as Record<string, unknown>
    const id = typeof body.id === 'string' ? body.id : ''
    if (!/^[a-f0-9]{12}$/.test(id)) throw new ApiError(400, 'That companion task ID is invalid.')
    const recordPath = companionPaths.record(id)
    const record = await readRepositoryFile<CompanionRecord>(githubContext, recordPath)
    if (!record) throw new ApiError(404, 'That companion task no longer exists.')
    const type = typeof body.type === 'string' ? body.type : ''
    const now = new Date().toISOString()
    if (type === 'claim') {
      await deleteRepositoryFile(githubContext, companionPaths.inbox(id), `nautilus: claim companion task ${id}`)
      const updated = { ...record, status: 'working' as const, updatedAt: now }
      await writeRepositoryFile(githubContext, recordPath, updated, `nautilus: start companion task ${id}`)
      return sendJson(response, 200, { record: updated })
    }
    if (type === 'result') {
      const status = body.status === 'failed' ? 'failed' : 'ready'
      const summary = typeof body.summary === 'string' ? body.summary.slice(0, 4000) : undefined
      const localBranch = typeof body.localBranch === 'string' ? body.localBranch.slice(0, 120) : undefined
      const updated: CompanionRecord = { ...record, status, updatedAt: now, ...(summary ? { summary } : {}), ...(localBranch ? { localBranch } : {}) }
      await writeRepositoryFile(githubContext, recordPath, updated, `nautilus: finish companion task ${id}`)
      return sendJson(response, 200, { record: updated })
    }
    if (type === 'rollback') {
      if (record.status !== 'accepted') throw new ApiError(409, 'Only an accepted companion task can be rolled back.')
      await writeRepositoryFile(githubContext, companionPaths.command(id), { id, action: 'rollback', createdAt: now }, `nautilus: request companion rollback ${id}`)
      const updated: CompanionRecord = { ...record, status: 'working', updatedAt: now }
      await writeRepositoryFile(githubContext, recordPath, updated, `nautilus: start companion rollback ${id}`)
      return sendJson(response, 202, { record: updated })
    }
    if (type === 'command-complete') {
      await deleteRepositoryFile(githubContext, companionPaths.command(id), `nautilus: complete companion command ${id}`)
      const action = body.action === 'rollback' ? 'rollback' : 'push'
      const updated: CompanionRecord = { ...record, status: 'accepted', updatedAt: now, summary: action === 'rollback' ? 'The approved companion change was rolled back on its branch.' : record.summary }
      await writeRepositoryFile(githubContext, recordPath, updated, `nautilus: accept companion task ${id}`)
      return sendJson(response, 200, { record: updated })
    }
    throw new ApiError(400, 'That companion event is not supported.')
  } catch (error) {
    return handleError(response, error)
  }
}
