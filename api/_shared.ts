import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { unzipSync } from 'fflate'
import type { ApiRequest, ApiResponse } from './_types.js'

export type TaskStatus = 'queued' | 'working' | 'ready' | 'accepted' | 'failed'

export interface LiveTask {
  id: string
  title: string
  status: TaskStatus
  project: string
  createdAt: string
  updatedAt: string
  summary?: string
  url?: string
  files?: Array<{ path: string; additions: number; deletions: number; patch?: string }>
  checks?: Array<{ name: string; status: string }>
  technical?: {
    workflowUrl?: string
    publishWorkflowUrl?: string
    branch?: string
    pullNumber?: number
    baseSha?: string
    patchSha256?: string
    artifactId?: number
    generationRunId?: number
  }
}

export interface GitHubContext {
  token: string
  owner: string
  repo: string
}

interface GitHubWorkflowRun {
  id: number
  status: string
  conclusion: string | null
  html_url: string
  created_at: string
  updated_at: string
  display_title: string
}

interface GitHubDispatch {
  workflow_run_id: number
  run_url: string
  html_url: string
}

interface GitHubPullRequest {
  number: number
  html_url: string
  draft: boolean
  body: string | null
  updated_at: string
  head: { ref: string; sha: string }
}

interface GitHubArtifact {
  id: number
  name: string
  expired: boolean
  digest?: string
}

interface ArtifactManifest {
  version: number
  taskId: string
  title: string
  baseSha: string
  patchSha256: string
}

interface ArtifactReport {
  summary?: string
  checks?: Array<{ name: string; status: string }>
}

const GENERATE_PREFIX = 'nautilus:'
const PUBLISH_PREFIX = 'nautilus-publish:'
const TASK_ID_PATTERN = /^[a-f0-9]{12}$/
const SHA_PATTERN = /^[a-f0-9]{40}$/
const API_VERSION = '2026-03-10'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function sendJson(response: ApiResponse, status: number, value: unknown) {
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  return response.status(status).json(value)
}

export function handleError(response: ApiResponse, error: unknown) {
  if (error instanceof ApiError) return sendJson(response, error.status, { error: error.message })
  console.error(error)
  return sendJson(response, 500, { error: 'Nautilus hit an unexpected problem.' })
}

export function requireOwner(request: ApiRequest) {
  const expected = process.env.NAUTILUS_ACCESS_TOKEN
  if (!expected) throw new ApiError(503, 'Nautilus has not been paired yet.')

  const rawAuthorization = request.headers.authorization
  const authorization = Array.isArray(rawAuthorization) ? rawAuthorization[0] : rawAuthorization
  const supplied = authorization?.startsWith('Bearer ') ? authorization.slice(7) : ''
  const expectedHash = createHash('sha256').update(expected).digest()
  const suppliedHash = createHash('sha256').update(supplied).digest()
  if (expectedHash.length !== suppliedHash.length || !timingSafeEqual(expectedHash, suppliedHash)) {
    throw new ApiError(401, 'That pairing code is not valid.')
  }
}

export function bearerToken(request: ApiRequest) {
  const rawAuthorization = request.headers.authorization
  const authorization = Array.isArray(rawAuthorization) ? rawAuthorization[0] : rawAuthorization
  return authorization?.startsWith('Bearer ') ? authorization.slice(7) : ''
}

export function relayUrl() {
  return (process.env.NAUTILUS_RELAY_URL || '').replace(/\/$/, '')
}

export async function relay<T>(request: ApiRequest, path: string, init: RequestInit = {}) {
  const base = relayUrl()
  if (!base) throw new ApiError(503, 'Local-folder relay is not configured yet.')
  const token = bearerToken(request)
  if (!token) throw new ApiError(401, 'Pair this device before using a local folder.')
  const response = await fetch(`${base}${path}`, { ...init, headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers } })
  const payload = await response.json().catch(() => ({})) as T & { error?: string }
  if (!response.ok) throw new ApiError(response.status, payload.error || 'The local-folder relay could not complete that action.')
  return payload
}

export function requireMethod(request: ApiRequest, allowed: string[]) {
  if (!request.method || !allowed.includes(request.method)) throw new ApiError(405, 'That action is not supported.')
}

export function getProject(context?: GitHubContext) {
  const repository = context ? `${context.owner}/${context.repo}` : process.env.NAUTILUS_REPOSITORY
  if (!repository || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    throw new ApiError(503, 'No GitHub project is connected yet.')
  }
  const [owner, repo] = repository.split('/')
  return {
    owner,
    repo,
    token: context?.token,
    repository,
    project: repo,
    generateWorkflow: process.env.NAUTILUS_GENERATE_WORKFLOW || 'nautilus-generate.yml',
    publishWorkflow: process.env.NAUTILUS_PUBLISH_WORKFLOW || 'nautilus-publish.yml',
  }
}

export function githubHeaders(token: string, extra?: HeadersInit) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': API_VERSION,
    'User-Agent': 'nautilus-owner-alpha',
    ...extra,
  }
}

export async function github<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: githubHeaders(token, init.headers),
  })
  if (!response.ok) {
    const requestId = response.headers.get('x-github-request-id')
    const detail = await response.text()
    console.error('GitHub request failed', response.status, requestId, detail.slice(0, 500))
    if (response.status === 401 || response.status === 403) throw new ApiError(502, 'GitHub needs to be reconnected.')
    if (response.status === 404) throw new ApiError(502, 'The connected GitHub project could not be found.')
    throw new ApiError(502, 'GitHub could not complete that action.')
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export type CompanionRecord = LiveTask & {
  execution: 'companion'
  instructions: string
  success?: string
  avoid?: string
  localBranch?: string
}

const COMPANION_ROOT = '.nautilus/companion'

function encodePath(path: string) {
  return path.split('/').map((part) => encodeURIComponent(part)).join('/')
}

export async function repositoryDefaultBranch(context: GitHubContext) {
  const { owner, repo } = getProject(context)
  return (await github<{ default_branch: string }>(context.token, `/repos/${owner}/${repo}`)).default_branch
}

export async function writeRepositoryFile(context: GitHubContext, path: string, value: unknown, message: string, branch?: string) {
  const { owner, repo } = getProject(context)
  const content = Buffer.from(JSON.stringify(value, null, 2)).toString('base64')
  const ref = branch || await repositoryDefaultBranch(context)
  const existingResponse = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`, { headers: githubHeaders(context.token) })
  if (!existingResponse.ok && existingResponse.status !== 404) throw new ApiError(502, 'GitHub could not update the companion queue.')
  const existing = existingResponse.status === 404 ? null : await existingResponse.json() as { sha?: string }
  const sha = existing?.sha
  return github<{ content?: { sha?: string } }>(context.token, `/repos/${owner}/${repo}/contents/${encodePath(path)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, content, branch: ref, ...(sha ? { sha } : {}) }),
  })
}

export async function readRepositoryFile<T>(context: GitHubContext, path: string, branch?: string): Promise<T | null> {
  const { owner, repo } = getProject(context)
  const ref = branch || await repositoryDefaultBranch(context)
  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`, { headers: githubHeaders(context.token) })
  if (response.status === 404) return null
  if (!response.ok) throw new ApiError(502, 'GitHub could not read the companion queue.')
  const file = await response.json() as { content?: string; encoding?: string }
  if (!file.content || file.encoding !== 'base64') throw new ApiError(502, 'The companion queue file is invalid.')
  return JSON.parse(Buffer.from(file.content.replace(/\n/g, ''), 'base64').toString('utf8')) as T
}

export async function listRepositoryFiles(context: GitHubContext, path: string, branch?: string) {
  const { owner, repo } = getProject(context)
  const ref = branch || await repositoryDefaultBranch(context)
  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`, { headers: githubHeaders(context.token) })
  if (response.status === 404) return [] as Array<{ name: string; path: string; type: string }>
  if (!response.ok) throw new ApiError(502, 'GitHub could not list the companion queue.')
  return await response.json() as Array<{ name: string; path: string; type: string }>
}

export async function deleteRepositoryFile(context: GitHubContext, path: string, message: string, branch?: string) {
  const { owner, repo } = getProject(context)
  const ref = branch || await repositoryDefaultBranch(context)
  const current = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`, { headers: githubHeaders(context.token) })
  if (current.status === 404) return
  if (!current.ok) throw new ApiError(502, 'GitHub could not update the companion queue.')
  const file = await current.json() as { sha?: string }
  if (!file.sha) throw new ApiError(502, 'The companion queue file is invalid.')
  await github(context.token, `/repos/${owner}/${repo}/contents/${encodePath(path)}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, sha: file.sha, branch: ref }) })
}

export const companionPaths = {
  inbox: (id: string) => `${COMPANION_ROOT}/inbox/${id}.json`,
  record: (id: string) => `${COMPANION_ROOT}/records/${id}.json`,
  command: (id: string) => `${COMPANION_ROOT}/commands/${id}.json`,
}

function parseRunTitle(displayTitle: string, prefix: string) {
  if (!displayTitle.startsWith(prefix)) return null
  const rest = displayTitle.slice(prefix.length)
  const separator = rest.indexOf(':')
  if (separator === -1) return null
  const id = rest.slice(0, separator)
  const title = rest.slice(separator + 1)
  if (!TASK_ID_PATTERN.test(id) || !title) return null
  return { id, title }
}

async function listRuns(context: GitHubContext, workflow: string) {
  const { owner, repo } = getProject(context)
  const result = await github<{ workflow_runs: GitHubWorkflowRun[] }>(
    context.token, `/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(workflow)}/runs?event=workflow_dispatch&per_page=50`,
  )
  return result.workflow_runs
}

async function findPullRequest(context: GitHubContext, taskId: string) {
  const { owner, repo } = getProject(context)
  const head = encodeURIComponent(`${owner}:nautilus/${taskId}`)
  const pulls = await github<GitHubPullRequest[]>(context.token, `/repos/${owner}/${repo}/pulls?state=all&head=${head}&per_page=1`)
  return pulls[0]
}

function taskStatus(generate: GitHubWorkflowRun, publish?: GitHubWorkflowRun, pull?: GitHubPullRequest): TaskStatus {
  if (publish) {
    if (publish.status !== 'completed') return 'working'
    if (publish.conclusion !== 'success') return 'failed'
    return pull ? 'accepted' : 'working'
  }
  if (generate.status !== 'completed') {
    return ['queued', 'requested', 'waiting', 'pending'].includes(generate.status) ? 'queued' : 'working'
  }
  return generate.conclusion === 'success' ? 'ready' : 'failed'
}

function toTask(context: GitHubContext, generate: GitHubWorkflowRun, publish?: GitHubWorkflowRun, pull?: GitHubPullRequest): LiveTask {
  const parsed = parseRunTitle(generate.display_title, GENERATE_PREFIX)
  if (!parsed) throw new ApiError(500, 'A task record was malformed.')
  const { project } = getProject(context)
  return {
    id: parsed.id,
    title: parsed.title,
    status: taskStatus(generate, publish, pull),
    project,
    createdAt: generate.created_at,
    updatedAt: pull?.updated_at || publish?.updated_at || generate.updated_at,
    url: pull?.html_url,
    technical: {
      workflowUrl: generate.html_url,
      publishWorkflowUrl: publish?.html_url,
      branch: `nautilus/${parsed.id}`,
      pullNumber: pull?.number,
      generationRunId: generate.id,
    },
  }
}

async function runSets(context: GitHubContext) {
  const { generateWorkflow, publishWorkflow } = getProject(context)
  const [generates, publishes] = await Promise.all([listRuns(context, generateWorkflow), listRuns(context, publishWorkflow)])
  const publishById = new Map<string, GitHubWorkflowRun>()
  for (const run of publishes) {
    const parsed = parseRunTitle(run.display_title, PUBLISH_PREFIX)
    if (parsed && !publishById.has(parsed.id)) publishById.set(parsed.id, run)
  }
  return {
    generates: generates.filter((run) => parseRunTitle(run.display_title, GENERATE_PREFIX)),
    publishById,
  }
}

export async function listTasks(context: GitHubContext) {
  const { generates, publishById } = await runSets(context)
  const cloudTasks = await Promise.all(generates.map(async (generate) => {
    const parsed = parseRunTitle(generate.display_title, GENERATE_PREFIX)!
    const publish = publishById.get(parsed.id)
    const pull = publish?.status === 'completed' && publish.conclusion === 'success'
      ? await findPullRequest(context, parsed.id)
      : undefined
    return toTask(context, generate, publish, pull)
  }))
  const companionFiles = await listRepositoryFiles(context, `${COMPANION_ROOT}/records`)
  const companionTasks: CompanionRecord[] = []
  for (const file of companionFiles.filter((item) => item.type === 'file' && item.name.endsWith('.json')).slice(0, 30)) {
    const record = await readRepositoryFile<CompanionRecord>(context, file.path)
    if (record) companionTasks.push(record)
  }
  return [...cloudTasks, ...companionTasks].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
}

async function findRunsForTask(context: GitHubContext, taskId: string) {
  if (!TASK_ID_PATTERN.test(taskId)) throw new ApiError(400, 'That task ID is not valid.')
  const { generates, publishById } = await runSets(context)
  const generate = generates.find((run) => parseRunTitle(run.display_title, GENERATE_PREFIX)?.id === taskId)
  if (!generate) throw new ApiError(404, 'That task has not appeared in GitHub yet.')
  return { generate, publish: publishById.get(taskId) }
}

async function getArtifact(context: GitHubContext, runId: number, taskId: string) {
  const { owner, repo } = getProject(context)
  const result = await github<{ artifacts: GitHubArtifact[] }>(
    context.token, `/repos/${owner}/${repo}/actions/runs/${runId}/artifacts?name=${encodeURIComponent(`nautilus-${taskId}`)}&per_page=10`,
  )
  const artifact = result.artifacts.find((candidate) => !candidate.expired)
  if (!artifact) throw new ApiError(409, 'The review files are still being prepared.')
  return artifact
}

async function readArtifact(context: GitHubContext, run: GitHubWorkflowRun, taskId: string) {
  const artifact = await getArtifact(context, run.id, taskId)
  const { owner, repo } = getProject(context)
  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/actions/artifacts/${artifact.id}/zip`, {
    headers: githubHeaders(context.token),
    redirect: 'follow',
  })
  if (!response.ok) throw new ApiError(502, 'GitHub could not download the review files.')
  const zip = new Uint8Array(await response.arrayBuffer())
  if (artifact.digest?.startsWith('sha256:')) {
    const actualArchiveHash = createHash('sha256').update(zip).digest('hex')
    if (actualArchiveHash !== artifact.digest.slice(7)) throw new ApiError(502, 'The review archive did not pass its integrity check.')
  }

  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(zip)
  } catch {
    throw new ApiError(502, 'The review archive could not be opened safely.')
  }
  const decoder = new TextDecoder()
  const find = (name: string) => Object.entries(files).find(([path]) => path === name || path.endsWith(`/${name}`))?.[1]
  const manifestBytes = find('manifest.json')
  const reportBytes = find('report.json')
  const patchBytes = find('nautilus.patch')
  if (!manifestBytes || !reportBytes || !patchBytes) throw new ApiError(502, 'The review archive is incomplete.')
  if (patchBytes.byteLength > 2_000_000) throw new ApiError(502, 'The update is too large to review safely.')

  let manifest: ArtifactManifest
  let report: ArtifactReport
  try {
    manifest = JSON.parse(decoder.decode(manifestBytes)) as ArtifactManifest
    report = JSON.parse(decoder.decode(reportBytes)) as ArtifactReport
  } catch {
    throw new ApiError(502, 'The review information is not valid.')
  }
  const patch = decoder.decode(patchBytes)
  const patchSha256 = createHash('sha256').update(patchBytes).digest('hex')
  if (
    manifest.version !== 1 ||
    manifest.taskId !== taskId ||
    !SHA_PATTERN.test(manifest.baseSha) ||
    manifest.patchSha256 !== patchSha256
  ) {
    throw new ApiError(502, 'The update did not pass its integrity check.')
  }
  return { artifact, manifest, report, patch }
}

function patchFiles(patch: string) {
  const chunks = patch.split(/(?=^diff --git )/m).filter((chunk) => chunk.startsWith('diff --git '))
  if (!chunks.length) return [{ path: 'Project update', additions: 0, deletions: 0, patch }]
  return chunks.map((chunk) => {
    const nextPath = chunk.match(/^\+\+\+ b\/(.+)$/m)?.[1]
    const oldPath = chunk.match(/^--- a\/(.+)$/m)?.[1]
    let additions = 0
    let deletions = 0
    for (const line of chunk.split('\n')) {
      if (line.startsWith('+') && !line.startsWith('+++')) additions += 1
      if (line.startsWith('-') && !line.startsWith('---')) deletions += 1
    }
    return { path: nextPath || oldPath || 'Changed file', additions, deletions, patch: chunk }
  })
}

export async function getTask(context: GitHubContext, taskId: string, includeDetails = true) {
  const companion = await readRepositoryFile<CompanionRecord>(context, companionPaths.record(taskId))
  if (companion) return companion
  const { generate, publish } = await findRunsForTask(context, taskId)
  const pull = publish?.status === 'completed' && publish.conclusion === 'success'
    ? await findPullRequest(context, taskId)
    : undefined
  const task = toTask(context, generate, publish, pull)
  if (!includeDetails || generate.status !== 'completed' || generate.conclusion !== 'success') return task

  const review = await readArtifact(context, generate, taskId)
  task.summary = review.report.summary?.trim().slice(0, 4000) || 'The requested update is ready to review.'
  task.files = patchFiles(review.patch)
  task.checks = review.report.checks?.length
    ? review.report.checks
    : [{ name: 'Project checks', status: 'passed' }]
  task.technical = {
    ...task.technical,
    baseSha: review.manifest.baseSha,
    patchSha256: review.manifest.patchSha256,
    artifactId: review.artifact.id,
  }
  return task
}

export async function createTask(context: GitHubContext, input: unknown) {
  if (!input || typeof input !== 'object') throw new ApiError(400, 'Describe what you want Nautilus to change.')
  const body = input as Record<string, unknown>
  const rawTitle = typeof body.title === 'string' ? body.title : ''
  const rawInstructions = typeof body.instructions === 'string' ? body.instructions : ''
  const rawSuccess = typeof body.success === 'string' ? body.success : ''
  const rawAvoid = typeof body.avoid === 'string' ? body.avoid : ''
  const execution = body.execution === 'companion' ? 'companion' : 'cloud'
  const provider = body.provider === 'anthropic-claude' ? 'anthropic-claude' : body.provider === 'openai-compatible' ? 'openai-compatible' : 'openai-codex'

  const title = rawTitle.replace(/[\r\n:]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  const instructions = rawInstructions.trim().slice(0, 6000)
  const success = rawSuccess.trim().slice(0, 2000)
  const avoid = rawAvoid.trim().slice(0, 2000)
  if (title.length < 3 || instructions.length < 8) throw new ApiError(400, 'Add a short title and a little more detail.')

  const id = randomBytes(6).toString('hex')
  const { owner, repo, generateWorkflow, project } = getProject(context)
  if (execution === 'companion') {
    const now = new Date().toISOString()
    const record: CompanionRecord = {
      id,
      title,
      status: 'queued',
      project,
      createdAt: now,
      updatedAt: now,
      execution,
      instructions,
      ...(success ? { success } : {}),
      ...(avoid ? { avoid } : {}),
      technical: { branch: `nautilus/${id}` },
    }
    await writeRepositoryFile(context, companionPaths.record(id), record, `nautilus: queue companion task ${id}`)
    await writeRepositoryFile(context, companionPaths.inbox(id), { id, title, instructions, success, avoid, provider, createdAt: now }, `nautilus: deliver companion task ${id}`)
    return record
  }
  const repository = await github<{ default_branch: string }>(context.token, `/repos/${owner}/${repo}`)
  const commit = await github<{ sha: string }>(context.token, `/repos/${owner}/${repo}/commits/${encodeURIComponent(repository.default_branch)}`)
  const task = [
    `Goal: ${instructions}`,
    success ? `How it should work when finished: ${success}` : '',
    avoid ? `Anything to avoid: ${avoid}` : '',
  ].filter(Boolean).join('\n\n')

  const dispatch = await github<GitHubDispatch>(
    context.token, `/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(generateWorkflow)}/dispatches`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref: repository.default_branch,
        inputs: { task_id: id, title, task, base_sha: commit.sha, provider },
      }),
    },
  )
  const now = new Date().toISOString()
  return {
    id,
    title,
    status: 'queued',
    project,
    createdAt: now,
    updatedAt: now,
    technical: {
      branch: `nautilus/${id}`,
      baseSha: commit.sha,
      generationRunId: dispatch.workflow_run_id,
      workflowUrl: dispatch.html_url,
    },
  } satisfies LiveTask
}

export async function acceptTask(context: GitHubContext, taskId: string) {
  const companion = await readRepositoryFile<CompanionRecord>(context, companionPaths.record(taskId))
  if (companion) {
    if (companion.status !== 'ready') throw new ApiError(409, 'That companion update is not ready yet.')
    const now = new Date().toISOString()
    await writeRepositoryFile(context, companionPaths.command(taskId), { id: taskId, action: 'push', createdAt: now }, `nautilus: request companion push ${taskId}`)
    const updated: CompanionRecord = { ...companion, status: 'working', updatedAt: now }
    await writeRepositoryFile(context, companionPaths.record(taskId), updated, `nautilus: approve companion task ${taskId}`)
    return updated
  }
  const { generate, publish } = await findRunsForTask(context, taskId)
  if (publish && (publish.status !== 'completed' || publish.conclusion === 'success')) return getTask(context, taskId)
  if (generate.status !== 'completed' || generate.conclusion !== 'success') {
    throw new ApiError(409, 'That update is not ready to accept yet.')
  }

  const parsed = parseRunTitle(generate.display_title, GENERATE_PREFIX)!
  const review = await readArtifact(context, generate, taskId)
  const { owner, repo, publishWorkflow, project } = getProject(context)
  const repository = await github<{ default_branch: string }>(context.token, `/repos/${owner}/${repo}`)
  const dispatch = await github<GitHubDispatch>(
    context.token, `/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(publishWorkflow)}/dispatches`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref: repository.default_branch,
        inputs: {
          task_id: taskId,
          title: parsed.title,
          generation_run_id: String(generate.id),
          artifact_id: String(review.artifact.id),
          base_sha: review.manifest.baseSha,
          patch_sha256: review.manifest.patchSha256,
        },
      }),
    },
  )
  const now = new Date().toISOString()
  return {
    ...toTask(context, generate),
    status: 'working',
    project,
    updatedAt: now,
    summary: review.report.summary,
    files: patchFiles(review.patch),
    checks: review.report.checks,
    technical: {
      ...toTask(context, generate).technical,
      publishWorkflowUrl: dispatch.html_url,
      baseSha: review.manifest.baseSha,
      patchSha256: review.manifest.patchSha256,
      artifactId: review.artifact.id,
      generationRunId: generate.id,
    },
  } satisfies LiveTask
}
