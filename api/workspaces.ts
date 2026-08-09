import type { ApiRequest, ApiResponse } from './_types.js'
import { getGitHubSession, getWorkspace, setWorkspace } from './_auth.js'
import { ApiError, handleError, requireMethod, sendJson } from './_shared.js'

type Repo = { name: string; full_name: string; private: boolean; default_branch: string; owner: { login: string } }

function requireSession(request: ApiRequest) {
  const session = getGitHubSession(request)
  if (!session) throw new ApiError(401, 'Sign in with GitHub to connect a workspace.')
  return session
}

async function github<T>(sessionToken: string, path: string, init?: RequestInit) {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${sessionToken}`,
      'X-GitHub-Api-Version': '2026-03-10',
      'User-Agent': 'nautilus-cloud-alpha',
      ...init?.headers,
    },
  })
  if (!response.ok) throw new ApiError(response.status === 401 ? 401 : 502, 'GitHub could not load your repositories.')
  return response.json() as Promise<T>
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET', 'POST'])
    const session = requireSession(request)
    if (request.method === 'GET') {
      const repos = await github<Repo[]>(session.accessToken, '/user/repos?per_page=50&sort=updated&affiliation=owner,collaborator,organization_member')
      return sendJson(response, 200, {
        workspace: getWorkspace(request),
        repositories: repos.map((repo) => ({ name: repo.name, fullName: repo.full_name, private: repo.private, defaultBranch: repo.default_branch, owner: repo.owner.login })),
      })
    }
    if (!request.body || typeof request.body !== 'object') throw new ApiError(400, 'Choose a repository first.')
    const body = request.body as Record<string, unknown>
    const owner = typeof body.owner === 'string' ? body.owner.trim() : ''
    const repo = typeof body.repo === 'string' ? body.repo.trim() : ''
    if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) throw new ApiError(400, 'That repository name is not valid.')
    await github(session.accessToken, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`)
    setWorkspace(response, { owner, repo, selectedAt: Date.now() })
    return sendJson(response, 200, { workspace: { owner, repo } })
  } catch (error) {
    return handleError(response, error)
  }
}

