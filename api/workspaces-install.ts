import type { ApiRequest, ApiResponse } from './_types.js'
import { getGitHubSession, getWorkspace } from './_auth.js'
import { ApiError, handleError, requireMethod, sendJson } from './_shared.js'

const files = ['nautilus-generate.yml', 'nautilus-publish.yml']

async function github<T>(token: string, path: string, init?: RequestInit) {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2026-03-10', 'User-Agent': 'nautilus-cloud-alpha', ...init?.headers },
  })
  if (!response.ok) throw new ApiError(response.status === 401 ? 401 : 502, 'GitHub could not install Nautilus in this project.')
  return response.status === 204 ? undefined as T : response.json() as Promise<T>
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['POST'])
    const session = getGitHubSession(request)
    const workspace = getWorkspace(request)
    if (!session || !workspace) throw new ApiError(401, 'Sign in and connect a project first.')
    const source = process.env.NAUTILUS_REPOSITORY
    if (!source) throw new ApiError(503, 'Nautilus workflow templates are not configured.')
    const templateToken = process.env.GITHUB_CONTROL_TOKEN || session.accessToken
    const sourceFiles = await Promise.all(files.map((file) => github<{ content: string }>(templateToken, `/repos/${source}/contents/.github/workflows/${file}`)))
    const repoPath = `/repos/${encodeURIComponent(workspace.owner)}/${encodeURIComponent(workspace.repo)}/contents/.github/workflows`
    const repo = await github<{ default_branch: string }>(session.accessToken, `/repos/${encodeURIComponent(workspace.owner)}/${encodeURIComponent(workspace.repo)}`)
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index]
      const targetPath = `${repoPath}/${file}`
      let sha: string | undefined
      try { sha = (await github<{ sha: string }>(session.accessToken, targetPath)).sha } catch (error) { if (!(error instanceof ApiError) || error.status !== 404) throw error }
      await github(session.accessToken, targetPath, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: `Add Nautilus workflow: ${file}`, content: sourceFiles[index].content.replace(/\s+$/g, ''), branch: repo.default_branch, ...(sha ? { sha } : {}) }) })
    }
    return sendJson(response, 200, { installed: true, files })
  } catch (error) { return handleError(response, error) }
}
